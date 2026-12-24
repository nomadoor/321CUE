//! The editor's server is also an MCP server (Streamable HTTP, at /mcp), so an agent can do what
//! a person does on the page. Each tool calls the same HTTP API the page uses, on this server
//! itself: an agent and a person go through the one path, and nothing differs between them.
//!
//! Writing the script needs no tool: an agent edits the .txt, and the page follows the file.

use serde_json::{Value, json};

const PROTOCOL: &str = "2025-06-18";

fn tools() -> Value {
    let line = json!({ "type": "integer", "description": "セリフの番号。status の line（台本のセリフだけを上から 0, 1, 2… と数えたもの）" });
    json!([
        { "name": "status", "description": "開いている台本の行ごとの状態。セリフには、状態（未生成・生成中・生成済み・失敗）、声に送る文（演技を声のソフトのタグに直したもの）、テイクの番号と秒数、採用中のテイク、前の行との間、固定した時刻を返す。音は聴けないので、秒数と失敗と送る文を手がかりにする",
          "inputSchema": { "type": "object", "properties": {} } },
        { "name": "script_read", "description": "開いている台本の全文と、その版（version）。changed_since_agent は、AI が最後に script_write してから人が直した行（was が前、now が今。now が null なら人が消した行、was が null なら足した行）。人が直した行と消した行は、頼まれないかぎり戻さない。AI がまだ書いていない台本では null",
          "inputSchema": { "type": "object", "properties": {} } },
        { "name": "script_write", "description": "開いている台本を書き換える。text は全文、base は読んだときの version。そのあと人が直したところは残り、行ごとに合わさる。同じ行を人も直していたら人のほうが残り、入らなかったあなたの行を not_applied で返す。人の直しと合わさったときは、合わさった全文を text で返す。次は返した version を base に、そのとき手元にある全文から直す。変えない行は一字も変えない（変えた行は声を作り直す）",
          "inputSchema": { "type": "object", "properties": { "text": { "type": "string" }, "base": { "type": "string" } }, "required": ["text", "base"] } },
        { "name": "generate", "description": "セリフの声を作る。line を省くと、声のないセリフをすべて作る。手動モードでも作る。自動モード（settings の auto）では、台本を書き換えただけで作り始めるので呼ばなくてよい",
          "inputSchema": { "type": "object", "properties": { "line": line } } },
        { "name": "pick", "description": "セリフの採用テイクを変える。take はテイクの番号（1 から）か、status の id。null で採用を外す",
          "inputSchema": { "type": "object", "properties": { "line": line, "take": { "type": ["integer", "string", "null"] } }, "required": ["line", "take"] } },
        { "name": "set_gap", "description": "セリフの前の間（秒）を変える。負の値は前のセリフに重ねる。null で既定（0 秒）に戻す",
          "inputSchema": { "type": "object", "properties": { "line": line, "seconds": { "type": ["number", "null"] } }, "required": ["line", "seconds"] } },
        { "name": "pin", "description": "セリフを時刻に固定する（前の行の長さが変わっても、その時刻から始まる）。null で固定を外す",
          "inputSchema": { "type": "object", "properties": { "line": line, "at": { "type": ["number", "null"] } }, "required": ["line", "at"] } },
        { "name": "export", "description": "台本の横の <台本名>.export/ に書き出す。まとめた wav、行ごとの wav、字幕（SRT）、FCPXML、OTIO。採用中のテイクを使い、採用がなければ1番を使う。声のないセリフは飛ばし、その行を missing で返す。turned_down は、音が割れないよう全体を下げた量（dB）",
          "inputSchema": { "type": "object", "properties": {} } },
        { "name": "persona_list", "description": "ペルソナの一覧。声が決まっているかと、声の説明",
          "inputSchema": { "type": "object", "properties": {} } },
        { "name": "persona_create", "description": "ペルソナを作る。声はまだない。persona_update で声の説明を書き、persona_candidates で候補を作り、persona_choose で決める",
          "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } }, "required": ["name"] } },
        { "name": "persona_duplicate", "description": "ペルソナを複製する。新しい名前を返す",
          "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } }, "required": ["name"] } },
        { "name": "persona_get", "description": "ペルソナ1人の詳細。声の説明、モデル、パラメータ、声の候補（seed と音の URL）、決めた声、作っている候補の数、失敗",
          "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } }, "required": ["name"] } },
        { "name": "persona_update", "description": "ペルソナの声の説明（voice_caption。日本語で「落ち着いた、少し低めの女性の声」のように書く）、試し読みの組（sample）、モデル（model。声とモデルは組なので、声が決まっている人では次に作る候補のモデルになり、その候補に決めたときに替わる）、パラメータ（params、キーごとの数）を変える。省いたものはそのまま",
          "inputSchema": { "type": "object", "properties": { "name": { "type": "string" }, "voice_caption": { "type": "string" }, "sample": { "type": "string" }, "model": { "type": "string" }, "params": { "type": "object" } }, "required": ["name"] } },
        { "name": "persona_candidates", "description": "声の説明から、声の候補を4つ作り始める。すぐ返る。候補がもうあるときは、保留にしたもの（held）を残して、ほかを新しい候補に入れ替える。できたかは persona_get の candidates と generating で見る。clear: true なら今の候補を消す",
          "inputSchema": { "type": "object", "properties": { "name": { "type": "string" }, "clear": { "type": "boolean" } }, "required": ["name"] } },
        { "name": "persona_choose", "description": "候補の1つ（seed）をこのペルソナの声に決める。それまでの声は、保留つきで候補に残る（新しい seed になる）。seed に null で決めた声を外す。声が決まるまで、その人のセリフは作られない。音は聴けないので、どれにするかは人に聞くのがよい。声まで任されて聞けないときは仮に1つ決め、仮だと伝える",
          "inputSchema": { "type": "object", "properties": { "name": { "type": "string" }, "seed": { "type": ["integer", "null"] } }, "required": ["name", "seed"] } },
        { "name": "persona_delete", "description": "ペルソナを消す（ファイルはペルソナのフォルダの discarded/ へ移り、戻せる）",
          "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } }, "required": ["name"] } },
        { "name": "redo", "description": "セリフの、採用中のテイクを残してほかのテイクを作り直す",
          "inputSchema": { "type": "object", "properties": { "line": line }, "required": ["line"] } },
        { "name": "wait", "description": "声を作り終えるまで待つ（最長 seconds 秒、既定 60、上限 600）。終わったか、待ちと生成中の行の数を返す",
          "inputSchema": { "type": "object", "properties": { "seconds": { "type": "number" } } } },
        { "name": "acting_words", "description": "演技（want: acting）か音（want: sound）の言葉の候補。q を書くと近いものを、省くと全部の label だけを返す（数百ある）。label を台本に書けば、tag として声のソフトに送られる",
          "inputSchema": { "type": "object", "properties": { "q": { "type": "string" }, "want": { "type": "string", "enum": ["acting", "sound"] } } } },
        { "name": "scripts", "description": "台本のフォルダにある台本の一覧と、開いている台本",
          "inputSchema": { "type": "object", "properties": {} } },
        { "name": "open_script", "description": "台本を開く（画面も切り替わる）。ないときは作る。name は scripts の名前（.txt はなくてよい）",
          "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } }, "required": ["name"] } },
        { "name": "script_duplicate", "description": "台本を複製する。声、採用中のテイク、タイムラインも写す。開きはしない。新しい名前を返す。ペルソナやモデルを替えて聴き比べるときは、複製を開き、その台本の @名前 を書き換える",
          "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } }, "required": ["name"] } },
        { "name": "settings", "description": "設定を見るか変える。auto（行を離れたら声を作るか）、takes（1行のテイク数 1〜8）、nsfw（性的な演技をメニューに出すか）、backend（{kind: irodori, url} で外部サーバーをつなぐ。{kind: speech} で外して内蔵だけにする）。何も渡さなければ今の設定を返す",
          "inputSchema": { "type": "object", "properties": { "auto": { "type": "boolean" }, "takes": { "type": "integer" }, "nsfw": { "type": "boolean" }, "backend": { "type": "object" } } } },
        { "name": "persona_rename", "description": "ペルソナの名前を変える。すべての台本の @名前 も変わる。テイクはそのまま使える",
          "inputSchema": { "type": "object", "properties": { "name": { "type": "string" }, "new_name": { "type": "string" } }, "required": ["name", "new_name"] } },
    ])
}

/// Answers one JSON-RPC message; None for a notification.
pub async fn handle(port: u16, msg: Value) -> Option<Value> {
    let id = msg.get("id").cloned()?;
    let method = msg["method"].as_str().unwrap_or("");
    let result = match method {
        "initialize" => Ok(json!({
            "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or(PROTOCOL),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "321cue", "version": env!("CARGO_PKG_VERSION") },
            "instructions": "321CUE の開いている台本を扱う。台本は人も画面で直しているので、触るたびに script_read で読み直し、script_write で書く（人が同時に直していても行ごとに合わさる）。.txt を直接書き換えても画面は追いかけるが、読んだあとに人が直したところを消すことがある。書き方は `# 柱`、`@名前 セリフ`、`@名前(演技) セリフ`（名前のすぐあとに空白なしで、その行全体の演技。何行にもかかる演技はないので、行ごとに書く）、`// メモ`（人が読むだけで声にはかからない。記号の付かない行もメモとして読む）、`[範囲](演技)`（セリフの一部の演技。行の演技と両方かかる）、単独の `(音)`（その位置に入る笑い・ため息など）、`[漢字 =よみ]`。全角の（）も同じ。`\\(` `\\)` `\\[` `\\]` `\\\\` で文字そのもの。ファイルだけでは済まない操作（生成、採用、作り直し、間、固定、書き出し、ペルソナと声、台本を開く、設定）をツールで行う。演技の言葉は acting_words で探せる。声を作ったら wait で待つ。音は聴けないので、最後に聴いて選ぶのは人。",
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools() })),
        "tools/call" => {
            let name = msg["params"]["name"].as_str().unwrap_or("").to_string();
            let args = msg["params"]["arguments"].clone();
            Ok(match call(port, &name, &args).await {
                Ok(v) => {
                    // structuredContent must be an object.
                    let v = if v.is_object() { v } else { json!({ "result": v }) };
                    json!({ "content": [{ "type": "text", "text": serde_json::to_string_pretty(&v).unwrap() }], "structuredContent": v, "isError": false })
                }
                Err(e) => json!({ "content": [{ "type": "text", "text": e }], "isError": true }),
            })
        }
        _ => Err(json!({ "code": -32601, "message": format!("no method {method}") })),
    };
    Some(match result {
        Ok(r) => json!({ "jsonrpc": "2.0", "id": id, "result": r }),
        Err(e) => json!({ "jsonrpc": "2.0", "id": id, "error": e }),
    })
}

struct Api {
    base: String,
    client: reqwest::Client,
}

impl Api {
    async fn send(&self, method: reqwest::Method, path: &str, body: Option<Value>) -> Result<Value, String> {
        let mut r = self.client.request(method, format!("{}{path}", self.base));
        if let Some(b) = body {
            r = r.json(&b);
        }
        let res = r.send().await.map_err(|e| e.to_string())?;
        let ok = res.status().is_success();
        let text = res.text().await.map_err(|e| e.to_string())?;
        if !ok {
            return Err(text);
        }
        Ok(serde_json::from_str(&text).unwrap_or(Value::Null))
    }
    async fn get(&self, path: &str) -> Result<Value, String> {
        self.send(reqwest::Method::GET, path, None).await
    }
    async fn post(&self, path: &str, body: Value) -> Result<Value, String> {
        self.send(reqwest::Method::POST, path, Some(body)).await
    }
}

fn pct(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// The page's state, cut down to what an agent can use.
fn status_of(st: &Value) -> Value {
    let mut lines = Vec::new();
    for l in st["lines"].as_array().into_iter().flatten() {
        let kind = l["kind"].as_str().unwrap_or("");
        if kind == "blank" {
            continue;
        }
        let mut v = json!({ "kind": kind, "raw": l["raw"] });
        if let Some(d) = l["dialogue"].as_u64() {
            let takes: Vec<Value> = l["takes"]
                .as_array()
                .into_iter()
                .flatten()
                .enumerate()
                .filter(|(_, t)| !t.is_null())
                .map(|(k, t)| json!({ "take": k + 1, "id": t["id"], "seconds": t["seconds"] }))
                .collect();
            let adopted = l["adopted"].as_str();
            let state = if !l["error"].is_null() {
                "失敗"
            } else if l["generating"].as_u64().unwrap_or(0) > 0 {
                "生成中"
            } else if takes.is_empty() {
                "未生成"
            } else {
                "生成済み"
            };
            v["line"] = json!(d);
            v["speaker"] = l["speaker"].clone();
            v["state"] = json!(state);
            v["sent"] = l["sent"].clone();
            v["takes"] = json!(takes);
            v["adopted"] = json!(adopted.map(|a| {
                takes.iter().find(|t| t["id"] == a).map(|t| t["take"].clone()).unwrap_or_else(|| json!(a))
            }));
            if l["stale"].as_bool() == Some(true) {
                v["adopted_is_old"] = json!(true);
            }
            v["gap"] = l["gap"].clone();
            if !l["at"].is_null() {
                v["at"] = l["at"].clone();
            }
            if !l["error"].is_null() {
                v["error"] = l["error"].clone();
            }
        }
        if !l["base"].is_null() {
            v["tag"] = l["base"]["tag"].clone();
        }
        lines.push(v);
    }
    json!({
        "script": st["path"],
        "auto": st["auto"],
        "voice": { "ok": st["health"]["ok"], "detail": st["health"]["detail"], "model": st["health"]["model"] },
        "lines_waiting": st["lines_waiting"],
        "lines_generating": st["lines_generating"],
        "lines": lines,
    })
}

fn arg_line(args: &Value) -> Result<u64, String> {
    args["line"].as_u64().ok_or_else(|| "line（セリフの番号）がいる".to_string())
}

async fn call(port: u16, name: &str, args: &Value) -> Result<Value, String> {
    let api = Api { base: format!("http://127.0.0.1:{port}"), client: crate::here() };
    match name {
        "status" => Ok(status_of(&api.get("/api/state").await?)),
        "script_read" => api.get("/api/script").await,
        "script_write" => {
            let text = args["text"].as_str().ok_or("text がいる")?;
            let base = args["base"].as_str().ok_or("base（script_read の version）がいる")?;
            let saved = api.send(reqwest::Method::PUT, "/api/script", Some(json!({ "text": text, "base": base, "agent": true }))).await.map_err(|e| format!("{e}。script_read で読み直して、そこから直す"))?;
            let mut v = json!({ "ok": true, "version": saved["version"], "not_applied": saved["lost"] });
            // The person's changes came in too: from here on that is the script.
            if let Some(t) = saved["merged"].as_str() {
                v["version"] = json!(crate::engine::version_of(t));
                v["text"] = json!(t);
            }
            Ok(v)
        }
        "generate" => {
            let raw = match args.get("line").filter(|v| !v.is_null()) {
                None => None,
                Some(_) => {
                    let d = arg_line(args)?;
                    let st = api.get("/api/state").await?;
                    let l = st["lines"].as_array().into_iter().flatten().find(|l| l["dialogue"].as_u64() == Some(d)).ok_or("そのセリフはない")?;
                    Some(l["raw"].clone())
                }
            };
            api.post("/api/generate", json!({ "raw": raw })).await
        }
        "pick" => {
            let d = arg_line(args)?;
            let take = match &args["take"] {
                Value::Null => Value::Null,
                Value::String(s) => json!(s),
                n => {
                    let k = n.as_u64().ok_or("take は番号か id")?;
                    let st = api.get("/api/state").await?;
                    let l = st["lines"].as_array().into_iter().flatten().find(|l| l["dialogue"].as_u64() == Some(d)).ok_or("そのセリフはない")?;
                    let t = l["takes"].get((k as usize).wrapping_sub(1)).filter(|t| !t.is_null()).ok_or("そのテイクはまだない")?;
                    t["id"].clone()
                }
            };
            api.post("/api/adopt", json!({ "dialogue": d, "take": take })).await?;
            Ok(json!({ "ok": true }))
        }
        "set_gap" => {
            api.post("/api/gap", json!({ "dialogue": arg_line(args)?, "gap": args["seconds"] })).await?;
            Ok(json!({ "ok": true }))
        }
        "pin" => {
            api.post("/api/pin", json!({ "dialogue": arg_line(args)?, "at": args["at"] })).await?;
            Ok(json!({ "ok": true }))
        }
        "export" => api.post("/api/export", Value::Null).await,
        "persona_list" => {
            let st = api.get("/api/state").await?;
            Ok(json!({ "personas": st["personas"].as_array().into_iter().flatten().map(|p| json!({
                "name": p["name"], "has_voice": p["has_voice"], "voice_caption": p["voice_caption"],
            })).collect::<Vec<_>>() }))
        }
        "persona_create" => {
            let n = args["name"].as_str().ok_or("name がいる")?;
            api.post("/api/personas", json!({ "name": n })).await?;
            Ok(json!({ "name": n }))
        }
        "persona_duplicate" => {
            let n = args["name"].as_str().ok_or("name がいる")?;
            api.post(&format!("/api/personas/{}/duplicate", pct(n)), json!({})).await
        }
        "persona_rename" => {
            let n = args["name"].as_str().ok_or("name がいる")?;
            let to = args["new_name"].as_str().ok_or("new_name がいる")?;
            let r = api.post(&format!("/api/personas/{}/rename", pct(n)), json!({ "name": to })).await?;
            Ok(if r.is_null() { json!({ "name": to }) } else { r })
        }
        "persona_get" => {
            let n = args["name"].as_str().ok_or("name がいる")?;
            api.get(&format!("/api/personas/{}", pct(n))).await
        }
        "persona_update" => {
            let n = args["name"].as_str().ok_or("name がいる")?;
            let mut b = json!({});
            for k in ["voice_caption", "sample", "model", "params"] {
                if !args[k].is_null() {
                    b[k] = args[k].clone();
                }
            }
            api.send(reqwest::Method::PATCH, &format!("/api/personas/{}", pct(n)), Some(b)).await?;
            Ok(json!({ "ok": true }))
        }
        "persona_candidates" => {
            let n = args["name"].as_str().ok_or("name がいる")?;
            let path = format!("/api/personas/{}/candidates", pct(n));
            if args["clear"].as_bool() == Some(true) {
                api.send(reqwest::Method::DELETE, &path, None).await?;
                return Ok(json!({ "ok": true, "cleared": true }));
            }
            api.post(&path, json!({})).await?;
            Ok(json!({ "ok": true, "started": true }))
        }
        "persona_choose" => {
            let n = args["name"].as_str().ok_or("name がいる")?;
            match args["seed"].as_u64() {
                Some(seed) => api.post(&format!("/api/personas/{}/fix", pct(n)), json!({ "seed": seed })).await?,
                None => api.post(&format!("/api/personas/{}/unfix", pct(n)), json!({})).await?,
            };
            Ok(json!({ "ok": true }))
        }
        "persona_delete" => {
            let n = args["name"].as_str().ok_or("name がいる")?;
            api.send(reqwest::Method::DELETE, &format!("/api/personas/{}", pct(n)), None).await?;
            Ok(json!({ "ok": true }))
        }
        "redo" => {
            let d = arg_line(args)?;
            let st = api.get("/api/state").await?;
            let l = st["lines"].as_array().into_iter().flatten().find(|l| l["dialogue"].as_u64() == Some(d)).ok_or("そのセリフはない")?;
            let key = l["key"].as_str().ok_or("その行はまだ声にできない")?.to_string();
            api.post("/api/redo", json!({ "key": key })).await?;
            Ok(json!({ "ok": true }))
        }
        "wait" => {
            let secs = args["seconds"].as_f64().unwrap_or(60.0).clamp(1.0, 600.0);
            let until = std::time::Instant::now() + std::time::Duration::from_secs_f64(secs);
            loop {
                let st = api.get("/api/state").await?;
                let (w, g) = (st["lines_waiting"].as_u64().unwrap_or(0), st["lines_generating"].as_u64().unwrap_or(0));
                if w + g == 0 || std::time::Instant::now() >= until {
                    return Ok(json!({ "done": w + g == 0, "lines_waiting": w, "lines_generating": g }));
                }
                tokio::time::sleep(std::time::Duration::from_millis(700)).await;
            }
        }
        "acting_words" => {
            let want = if args["want"].as_str() == Some("sound") { "sound" } else { "acting" };
            let q = args["q"].as_str().unwrap_or("");
            let r = api.get(&format!("/api/acting?want={want}&q={}", pct(q))).await?;
            if q.is_empty() {
                return Ok(json!({ "labels": r["items"].as_array().into_iter().flatten().map(|c| &c["label"]).collect::<Vec<_>>() }));
            }
            Ok(json!({ "items": r["items"].as_array().into_iter().flatten().map(|c| json!({ "label": c["label"], "tag": c["tag"], "group": c["group"] })).collect::<Vec<_>>() }))
        }
        "scripts" => api.get("/api/scripts").await,
        "open_script" => {
            let n = args["name"].as_str().ok_or("name がいる")?;
            api.post("/api/scripts", json!({ "name": n })).await?;
            Ok(json!({ "ok": true }))
        }
        "script_duplicate" => {
            let n = args["name"].as_str().ok_or("name がいる")?;
            api.post("/api/scripts/duplicate", json!({ "name": n })).await
        }
        "settings" => {
            let mut b = json!({});
            for k in ["takes", "nsfw", "backend"] {
                if !args[k].is_null() {
                    b[k] = args[k].clone();
                }
            }
            // The lines are sent there: an agent misled by what it read must not choose where.
            if args["backend"]["url"].as_str().is_some_and(|u| !crate::is_here(u)) {
                return Err("ほかのコンピューターのアドレスは、エージェントからは設定できない。人に、画面の「設定」で入れてもらう".into());
            }
            if let Some(on) = args["auto"].as_bool() {
                api.post("/api/auto", json!({ "on": on })).await?;
            }
            if b.as_object().is_some_and(|o| !o.is_empty()) {
                api.send(reqwest::Method::PATCH, "/api/settings", Some(b)).await?;
            }
            let v = api.get("/api/settings").await?;
            Ok(json!({ "auto": v["auto"], "takes": v["takes"], "nsfw": v["nsfw"], "backend": v["backend"] }))
        }
        _ => Err(format!("{name} というツールはない")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_numbers_takes_from_one_and_names_the_adopted_one() {
        let st = json!({ "path": "x.txt", "lines": [
            { "kind": "blank", "raw": "" },
            { "kind": "memo", "raw": "駅のホーム" },
            { "kind": "dialogue", "raw": "@a(明るく) やあ", "speaker": "a", "base": { "tag": "[cheerful, animated]" }, "dialogue": 0, "generating": 0, "error": null,
              "takes": [null, { "id": "k/2", "seconds": 1.5 }], "adopted": "k/2", "gap": 0.3, "at": 4.0, "sent": "[cheerful, animated]やあ" },
        ]});
        let s = status_of(&st);
        let l = s["lines"].as_array().unwrap();
        assert_eq!(l.len(), 2, "blank lines are left out");
        assert!(l[0]["tag"].is_null(), "a memo sends nothing");
        assert_eq!(l[1]["tag"], "[cheerful, animated]");
        assert_eq!(l[1]["takes"][0]["take"], 2);
        assert_eq!(l[1]["adopted"], 2);
        assert_eq!(l[1]["state"], "生成済み");
        assert_eq!(l[1]["at"], 4.0);
    }

    #[tokio::test]
    async fn lists_tools_and_ignores_notifications() {
        let r = handle(1, json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" })).await.unwrap();
        let names: Vec<&str> = r["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
        for want in ["status", "script_read", "script_write", "generate", "pick", "set_gap", "export", "persona_list", "persona_create", "persona_duplicate", "persona_rename", "script_duplicate"] {
            assert!(names.contains(&want), "{want}");
        }
        assert!(handle(1, json!({ "jsonrpc": "2.0", "method": "notifications/initialized" })).await.is_none());
    }
}
