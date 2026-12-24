//! 321CUE's own window: the page shown in the web view the system has (WebView2 on Windows, WebKit
//! on a Mac). Closing it ends 321CUE. Only when 321CUE was not started from a terminal.

use std::sync::Arc;
use tokio::sync::Notify;

/// What the window is asked to do.
#[cfg_attr(not(any(windows, target_os = "macos")), allow(dead_code))]
pub enum Ask {
    /// Show the page. `quit` ends 321CUE.
    Open { page: String, quit: Arc<Notify> },
    /// Come to the front: 321CUE was started again.
    Front,
    /// Close it, as its × does: 終了 on a Mac.
    #[cfg(target_os = "macos")]
    Close,
    /// Have a folder chosen, in a panel of the window's; begun at the path, its button saying the words. None when it is closed without choosing.
    #[cfg(target_os = "macos")]
    Pick(std::path::PathBuf, String, tokio::sync::oneshot::Sender<Option<std::path::PathBuf>>),
    Dark(bool),
    /// The page's language, for what is not on the page: the menu bar. Its words, by the Japanese ones.
    #[cfg(target_os = "macos")]
    Words(std::collections::HashMap<String, String>),
    /// The × was pressed, and then thought better of.
    Stay,
    /// 321CUE has ended.
    End,
}

#[cfg(not(any(windows, target_os = "macos")))]
mod view {
    #[derive(Clone)]
    pub struct Handle;
    impl Handle {
        pub fn ask(&self, _: super::Ask) {}
    }
    pub struct Window;
    pub fn new() -> (Handle, Window) {
        (Handle, Window)
    }
    impl Window {
        pub fn run(self) {}
    }
}
#[cfg(any(windows, target_os = "macos"))]
mod view {
    use super::{Ask, Notify};
    use std::{sync::{Arc, Mutex}, time::{Duration, Instant}};
    use tao::{
        dpi::LogicalSize,
        event::{Event, WindowEvent},
        event_loop::{ControlFlow, EventLoop, EventLoopBuilder, EventLoopProxy, EventLoopWindowTarget},
        platform::run_return::EventLoopExtRunReturn,
        window::{Theme, Window as Frame, WindowBuilder},
    };
    use wry::{NewWindowResponse, WebContext, WebView, WebViewBuilder};

    #[derive(Clone)]
    pub struct Handle(Arc<Mutex<EventLoopProxy<Ask>>>);
    impl Handle {
        pub fn ask(&self, a: Ask) {
            let _ = self.0.lock().unwrap().send_event(a);
        }
    }
    pub struct Window(EventLoop<Ask>, Handle);
    pub fn new() -> (Handle, Window) {
        let el = EventLoopBuilder::with_user_event().build();
        let h = Handle(Arc::new(Mutex::new(el.create_proxy())));
        #[cfg(target_os = "macos")]
        system::quit_by_closing(h.clone());
        (h.clone(), Window(el, h))
    }

    struct Shown {
        view: WebView,
        frame: Frame,
        dark: bool,
        quit: Arc<Notify>,
        /// When the × was pressed: the page is saving, or asking. Pressed again much later, it is not waited for.
        leaving: Option<Instant>,
    }

    const PAPER: [(u8, u8, u8, u8); 2] = [(255, 255, 255, 255), (24, 24, 24, 255)];
    fn theme(dark: bool) -> Theme {
        if dark { Theme::Dark } else { Theme::Light }
    }

    fn outside(to: &str) {
        if ["http://", "https://"].iter().any(|s| to.starts_with(s)) {
            let _ = crate::desktop::browse(to);
        }
    }

    fn open(el: &EventLoopWindowTarget<Ask>, web: &mut WebContext, h: &Handle, page: &str, quit: Arc<Notify>) -> anyhow::Result<Shown> {
        let data = crate::data_dir();
        let b = WindowBuilder::new()
            .with_title("321CUE")
            .with_min_inner_size(LogicalSize::new(760., 520.))
            .with_inner_size(LogicalSize::new(1360., 860.));
        let frame = system::frame(b, el, &data)?;
        let dark = frame.theme() == Theme::Dark;
        let (i, here) = (h.clone(), page.to_string());
        let view = WebViewBuilder::new_with_web_context(web)
            .with_background_color(PAPER[dark as usize])
            .with_ipc_handler(move |r| i.ask(match r.body().as_str() {
                "stay" => Ask::Stay,
                #[cfg(target_os = "macos")]
                w if w.starts_with('{') => Ask::Words(serde_json::from_str(w).unwrap_or_default()),
                d => Ask::Dark(d == "dark"),
            }))
            // Only the app itself is shown here; any other address opens in the browser. Not a file
            // dropped on the window, nor another program's kind of address: those would be run.
            .with_navigation_handler(move |to| to.starts_with(&here) || { outside(&to); false })
            .with_new_window_req_handler(|to, _| { outside(&to); NewWindowResponse::Deny })
            .with_url(page)
            .build(&frame)?;
        #[cfg(target_os = "macos")]
        system::fit(&view);
        Ok(Shown { view, frame, dark, quit, leaving: None })
    }

    impl Shown {
        /// The page saves what is being written, asks if takes are being made, and ends 321CUE.
        fn close(&mut self) {
            match self.leaving {
                // The page may not be there yet: nothing is written then, and the × can be pressed again.
                None if self.view.evaluate_script("typeof leave === 'function' ? leave() : ipc.postMessage('stay')").is_ok() => {
                    self.leaving = Some(Instant::now());
                    return;
                }
                Some(at) if at.elapsed() < Duration::from_secs(5) => return,
                _ => {}
            }
            self.frame.set_visible(false);
            self.quit.notify_one();
        }
    }

    impl Window {
        /// Runs until 321CUE has ended. Has to be on the first thread.
        pub fn run(self) {
            let Window(mut el, h) = self;
            let mut web = WebContext::new(Some(crate::data_dir().join("webview")));
            let mut shown: Option<Shown> = None;
            el.run_return(|e, el, flow| {
                *flow = ControlFlow::Wait;
                match e {
                    Event::UserEvent(Ask::Open { page, quit }) => match open(el, &mut web, &h, &page, quit) {
                        Ok(s) => shown = Some(s),
                        // No web view on this machine: the browser, as from a terminal.
                        Err(_) => drop(crate::desktop::browse(&page)),
                    },
                    Event::UserEvent(Ask::End) => {
                        if let Some(s) = shown.take() {
                            let _ = crate::write_setting(&crate::data_dir(), "window", system::place(&s.frame, s.dark));
                        }
                        *flow = ControlFlow::Exit;
                    }
                    // Not open yet: nothing to save.
                    #[cfg(target_os = "macos")]
                    Event::UserEvent(Ask::Close) if shown.is_none() => std::process::exit(0),
                    Event::UserEvent(a) => {
                        let Some(s) = &mut shown else { return };
                        match a {
                            Ask::Front => {
                                s.frame.set_minimized(false);
                                s.frame.set_focus();
                            }
                            Ask::Dark(d) => {
                                s.dark = d;
                                s.frame.set_theme(Some(theme(d)));
                            }
                            Ask::Stay => s.leaving = None,
                            #[cfg(target_os = "macos")]
                            Ask::Close => s.close(),
                            #[cfg(target_os = "macos")]
                            Ask::Pick(start, label, chosen) => system::pick(&s.frame, &start, &label, chosen),
                            #[cfg(target_os = "macos")]
                            Ask::Words(w) => system::speak(w),
                            Ask::Open { .. } | Ask::End => {}
                        }
                    }
                    // Pressed in the Dock while it is put away there.
                    #[cfg(target_os = "macos")]
                    Event::Reopen { .. } => {
                        if let Some(s) = &shown {
                            s.frame.set_minimized(false);
                            s.frame.set_focus();
                        }
                    }
                    Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                        if let Some(s) = &mut shown { s.close() }
                    }
                    _ => {}
                }
            });
        }
    }

    /// What Windows does its own way: the icon, and where the window stood.
    #[cfg(windows)]
    mod system {
        use super::*;
        use std::path::Path;
        use tao::{
            dpi::PhysicalSize,
            platform::windows::{IconExtWindows, WindowBuilderExtWindows, WindowExtWindows},
            window::Icon,
        };

        /// Where the window stood last (when neither maximized nor minimized) and how it looked. Kept in settings.json.
        #[derive(serde::Serialize, serde::Deserialize, Clone, Copy)]
        struct Place {
            /// Left, top, right, bottom.
            at: [i32; 4],
            max: bool,
            dark: bool,
        }

        /// WINDOWPLACEMENT: Windows itself keeps where a window goes back to, and puts one that would
        /// stand on a screen no longer there onto one that is.
        #[repr(C)]
        #[derive(Default)]
        struct Placement {
            length: u32,
            flags: u32,
            show: u32,
            min: [i32; 2],
            max: [i32; 2],
            at: [i32; 4],
        }
        const NORMAL: u32 = 1;
        const MAXIMIZED: u32 = 3;
        /// Minimized, and maximized again when it comes back.
        const BACK_TO_MAXIMIZED: u32 = 2;
        #[link(name = "user32")]
        unsafe extern "system" {
            fn GetWindowPlacement(window: isize, p: *mut Placement) -> i32;
            fn SetWindowPlacement(window: isize, p: *const Placement) -> i32;
        }
        fn placement() -> Placement {
            Placement { length: size_of::<Placement>() as u32, ..Default::default() }
        }
        pub fn place(frame: &Frame, dark: bool) -> serde_json::Value {
            let mut p = placement();
            unsafe { GetWindowPlacement(frame.hwnd() as isize, &mut p) };
            serde_json::json!(Place { at: p.at, max: p.show == MAXIMIZED || p.flags & BACK_TO_MAXIMIZED != 0, dark })
        }

        pub fn frame(mut b: WindowBuilder, el: &EventLoopWindowTarget<Ask>, data: &Path) -> anyhow::Result<Frame> {
            let old: Option<Place> = serde_json::from_value(crate::read_settings(data)["window"].clone()).ok();
            let icon = data.join("321cue.ico");
            let _ = std::fs::write(&icon, include_bytes!("../tools/windows/321cue.ico"));
            b = b
                .with_window_icon(Icon::from_path(&icon, None).ok())
                .with_taskbar_icon(Icon::from_path(&icon, Some(PhysicalSize::new(64, 64))).ok())
                .with_visible(old.is_none())
                .with_drag_and_drop(false);
            if let Some(p) = old {
                b = b.with_theme(Some(theme(p.dark)));
            }
            let frame = b.build(el)?;
            if let Some(p) = old {
                let show = if p.max { MAXIMIZED } else { NORMAL };
                unsafe { SetWindowPlacement(frame.hwnd() as isize, &Placement { show, at: p.at, ..placement() }) };
            }
            Ok(frame)
        }
    }

    /// What a Mac does its own way: the menu bar, 終了, the page's confirm(), and where the window stood.
    #[cfg(target_os = "macos")]
    mod system {
        use super::*;
        use block2::DynBlock;
        use objc2::{
            MainThreadMarker, MainThreadOnly, ffi::class_addMethod, msg_send, rc::Retained,
            runtime::{AnyClass, AnyObject, Bool, Imp, Sel}, sel,
        };
        use objc2_app_kit::{NSAlert, NSAlertFirstButtonReturn, NSApplication, NSEventModifierFlags, NSMenu, NSMenuItem, NSModalResponse, NSModalResponseOK, NSOpenPanel, NSWindow};
        use objc2_foundation::{NSString, NSURL, ns_string};
        use std::{cell::Cell, collections::HashMap, path::{Path, PathBuf}, sync::OnceLock};
        use tao::platform::macos::WindowExtMacOS;
        use wry::WebViewExtMacOS;

        static HANDLE: OnceLock<Handle> = OnceLock::new();

        /// The page's words by the Japanese ones; none while it is in Japanese.
        static WORDS: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);
        fn said(ja: &str) -> Retained<NSString> {
            NSString::from_str(WORDS.lock().unwrap().as_ref().and_then(|w| w.get(ja)).map_or(ja, |s| s))
        }
        pub fn speak(words: HashMap<String, String>) {
            *WORDS.lock().unwrap() = Some(words);
            menu();
        }

        /// 終了 (⌘Q, the Dock's menu, logging out) would end 321CUE at once, losing the line being
        /// written. The window is closed instead, which saves it.
        /// shortcut: logging out is stopped by it and has to be asked again, until tao tells of quitting.
        pub fn quit_by_closing(h: Handle) {
            let _ = HANDLE.set(h);
            unsafe extern "C-unwind" fn should(_: &AnyObject, _: Sel, app: &NSApplication) -> usize {
                // While something is being asked, that is answered first.
                if app.modalWindow().is_none() {
                    if let Some(h) = HANDLE.get() { h.ask(Ask::Close) }
                }
                0 // NSTerminateCancel
            }
            let app = NSApplication::sharedApplication(MainThreadMarker::new().expect("the first thread"));
            let delegate: Option<Retained<AnyObject>> = unsafe { msg_send![&app, delegate] };
            let f: unsafe extern "C-unwind" fn(&AnyObject, Sel, &NSApplication) -> usize = should;
            let Some(d) = delegate else { return };
            add(d.class(), sel!(applicationShouldTerminate:), unsafe { std::mem::transmute::<_, Imp>(f) }, c"Q@:@");
            // Set again, so that what it can do is looked at again.
            unsafe {
                let _: () = msg_send![&app, setDelegate: None::<&AnyObject>];
                let _: () = msg_send![&app, setDelegate: &*d];
            }
        }

        fn add(class: &AnyClass, name: Sel, f: Imp, types: &std::ffi::CStr) {
            let added = unsafe { class_addMethod(class as *const _ as *mut _, name, f, types.as_ptr()) };
            debug_assert!(added.as_bool(), "{name} is there already");
        }

        /// The Mac keeps where the window stood by itself, under this name, and puts it on a screen that is there.
        pub fn frame(mut b: WindowBuilder, el: &EventLoopWindowTarget<Ask>, data: &Path) -> anyhow::Result<Frame> {
            if let Some(dark) = crate::read_settings(data)["window"]["dark"].as_bool() {
                b = b.with_theme(Some(theme(dark)));
            }
            let frame = b.with_visible(false).build(el)?;
            let w = frame.ns_window() as *const AnyObject;
            let name = ns_string!("321CUE");
            unsafe {
                let _: Bool = msg_send![w, setFrameUsingName: name];
                let _: Bool = msg_send![w, setFrameAutosaveName: name];
            }
            menu();
            frame.set_visible(true);
            Ok(frame)
        }

        pub fn place(_: &Frame, dark: bool) -> serde_json::Value {
            serde_json::json!({ "dark": dark })
        }

        pub fn pick(frame: &Frame, start: &Path, label: &str, chosen: tokio::sync::oneshot::Sender<Option<PathBuf>>) {
            let panel = NSOpenPanel::openPanel(MainThreadMarker::new().expect("the first thread"));
            panel.setCanChooseFiles(false);
            panel.setCanChooseDirectories(true);
            panel.setCanCreateDirectories(true);
            panel.setPrompt(Some(&NSString::from_str(label)));
            panel.setDirectoryURL(Some(&NSURL::fileURLWithPath(&NSString::from_str(&start.to_string_lossy()))));
            let (chosen, of) = (Cell::new(Some(chosen)), panel.clone());
            let done = block2::RcBlock::new(move |r: NSModalResponse| {
                let path = (r == NSModalResponseOK).then(|| of.URL()?.path()).flatten().map(|p| p.to_string().into());
                if let Some(c) = chosen.take() { let _ = c.send(path); }
            });
            let window = unsafe { &*(frame.ns_window() as *const NSWindow) };
            panel.beginSheetModalForWindow_completionHandler(window, &done);
        }

        /// ⌘C, ⌘V and the like reach the page only through a menu that has them.
        fn menu() {
            let mtm = MainThreadMarker::new().expect("the first thread");
            let cmd = NSEventModifierFlags::Command;
            let menus: [(&str, &[(&str, Sel, &str, NSEventModifierFlags)]); 3] = [
                ("321CUE", &[
                    ("321CUEを隠す", sel!(hide:), "h", cmd),
                    ("ほかを隠す", sel!(hideOtherApplications:), "h", cmd.union(NSEventModifierFlags::Option)),
                    ("321CUEを終了", sel!(terminate:), "q", cmd),
                ]),
                ("編集", &[
                    ("取り消す", sel!(undo:), "z", cmd),
                    ("やり直す", sel!(redo:), "z", cmd.union(NSEventModifierFlags::Shift)),
                    ("カット", sel!(cut:), "x", cmd),
                    ("コピー", sel!(copy:), "c", cmd),
                    ("ペースト", sel!(paste:), "v", cmd),
                    ("すべてを選択", sel!(selectAll:), "a", cmd),
                ]),
                ("ウインドウ", &[
                    ("しまう", sel!(performMiniaturize:), "m", cmd),
                    ("閉じる", sel!(performClose:), "w", cmd),
                ]),
            ];
            let bar = NSMenu::new(mtm);
            for (title, items) in menus {
                let menu = NSMenu::initWithTitle(NSMenu::alloc(mtm), &said(title));
                for (title, action, key, with) in items {
                    let item = unsafe { menu.addItemWithTitle_action_keyEquivalent(&said(title), Some(*action), &NSString::from_str(key)) };
                    item.setKeyEquivalentModifierMask(*with);
                }
                let head = NSMenuItem::new(mtm);
                head.setSubmenu(Some(&menu));
                bar.addItem(&head);
            }
            NSApplication::sharedApplication(mtm).setMainMenu(Some(&bar));
        }

        /// Gives the web view the page's confirm(): wry has none, and WebKit then answers no unasked.
        pub fn fit(view: &WebView) {
            unsafe extern "C-unwind" fn confirm(_: &AnyObject, _: Sel, _: &AnyObject, text: &NSString, _: &AnyObject, done: &DynBlock<dyn Fn(Bool)>) {
                let alert = NSAlert::new(MainThreadMarker::new().expect("the first thread"));
                let text = text.to_string();
                let (head, rest) = text.split_once('\n').unwrap_or((&text, ""));
                alert.setMessageText(&NSString::from_str(head));
                alert.setInformativeText(&NSString::from_str(rest));
                alert.addButtonWithTitle(ns_string!("OK"));
                alert.addButtonWithTitle(&said("キャンセル")).setKeyEquivalent(ns_string!("\u{1b}"));
                done.call((Bool::new(alert.runModal() == NSAlertFirstButtonReturn),));
            }
            type Confirm = unsafe extern "C-unwind" fn(&AnyObject, Sel, &AnyObject, &NSString, &AnyObject, &DynBlock<dyn Fn(Bool)>);
            let view = view.webview();
            unsafe {
                let Some(d): Option<Retained<AnyObject>> = msg_send![&*view, UIDelegate] else { return };
                let name = sel!(webView:runJavaScriptConfirmPanelWithMessage:initiatedByFrame:completionHandler:);
                add(d.class(), name, std::mem::transmute::<Confirm, Imp>(confirm), c"v@:@@@@?");
                // WebKit looks at what a delegate can do when it is set.
                let _: () = msg_send![&*view, setUIDelegate: None::<&AnyObject>];
                let _: () = msg_send![&*view, setUIDelegate: &*d];
            }
        }
    }

    /// The two functions of WebView2Loader.dll the web view asks for. The DLL is carried inside
    /// 321cue.exe and loaded from the data folder: linked in the usual way, 321cue.exe would not
    /// start at all without the DLL beside it.
    #[cfg(windows)]
    mod loader {
        use std::{ffi::{CStr, c_void}, os::windows::ffi::OsStrExt, sync::OnceLock};
        const DLL: &[u8] = include_bytes!("../tools/windows/WebView2Loader.dll");
        const E_FAIL: i32 = 0x8000_4005_u32 as i32;

        #[link(name = "kernel32")]
        unsafe extern "system" {
            fn LoadLibraryW(path: *const u16) -> *mut c_void;
            fn GetProcAddress(module: *mut c_void, name: *const std::ffi::c_char) -> *mut c_void;
        }
        fn find(name: &CStr) -> *mut c_void {
            static MODULE: OnceLock<usize> = OnceLock::new();
            let m = *MODULE.get_or_init(|| {
                let p = crate::data_dir().join("WebView2Loader.dll");
                let there = || std::fs::read(&p).ok().as_deref() == Some(DLL);
                // Another version's is held until that 321CUE has ended: it has just been updated.
                for _ in 0..50 {
                    if there() {
                        break;
                    }
                    let _ = std::fs::create_dir_all(crate::data_dir());
                    if std::fs::write(&p, DLL).is_err() {
                        std::thread::sleep(std::time::Duration::from_millis(100));
                    }
                }
                if !there() {
                    return 0;
                }
                let w: Vec<u16> = p.as_os_str().encode_wide().chain([0]).collect();
                unsafe { LoadLibraryW(w.as_ptr()) as usize }
            }) as *mut c_void;
            if m.is_null() { m } else { unsafe { GetProcAddress(m, name.as_ptr()) } }
        }
        #[unsafe(no_mangle)]
        unsafe extern "system" fn CreateCoreWebView2EnvironmentWithOptions(dir: *const u16, data: *const u16, options: *mut c_void, done: *mut c_void) -> i32 {
            let f = find(c"CreateCoreWebView2EnvironmentWithOptions");
            if f.is_null() {
                return E_FAIL;
            }
            let f: unsafe extern "system" fn(*const u16, *const u16, *mut c_void, *mut c_void) -> i32 = unsafe { std::mem::transmute(f) };
            unsafe { f(dir, data, options, done) }
        }
        #[unsafe(no_mangle)]
        unsafe extern "system" fn GetAvailableCoreWebView2BrowserVersionString(dir: *const u16, version: *mut *mut u16) -> i32 {
            let f = find(c"GetAvailableCoreWebView2BrowserVersionString");
            if f.is_null() {
                return E_FAIL;
            }
            let f: unsafe extern "system" fn(*const u16, *mut *mut u16) -> i32 = unsafe { std::mem::transmute(f) };
            unsafe { f(dir, version) }
        }
    }
}
pub use view::{Handle, new};
