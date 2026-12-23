"""Irodori-TTS-Server, able to run DeNA's distilled checkpoints too (PDD: 4 or 2 steps instead of 40).

The distilled checkpoints need the model's output layer widened and their own sampler, as their
model cards show (https://huggingface.co/collections/dena-ai/irodori-tts-distill). For one of
them this puts both in place; for any other checkpoint it changes nothing. Then it starts the
server unchanged. Run it in the server's folder, with its environment, as one start command for
every model:

    cd Irodori-TTS-Server
    IRODORI_HF_CHECKPOINT=dena-ai/Irodori-TTS-v5-Small-PDD-4step \
      uv run --no-sync python /path/to/321CUE/tools/irodori_server.py --port 8088

The number of steps is read from the checkpoint's name (…-PDD-4step, …-PDD-2step), or from
IRODORI_PDD_STEPS. The steps and guidance a request asks for are not used: the guidance is
distilled into the weights. The patch follows the cards, made for irodori-tts 671c62b.
"""

import math
import os
import re
import sys

import irodori_tts.checkpoint
import irodori_tts.generation
import torch
from irodori_tts.rf import draw_initial_noise


def _steps() -> int | None:
    """The distilled model's steps, or None for any other model."""
    if os.environ.get("IRODORI_PDD_STEPS"):
        return int(os.environ["IRODORI_PDD_STEPS"])
    m = re.search(r"PDD-(\d+)step", os.environ.get("IRODORI_HF_CHECKPOINT", ""), re.IGNORECASE)
    return int(m.group(1)) if m else None


STEPS = _steps()


class PDDModel(irodori_tts.checkpoint.TextToLatentRFDiT):
    """Holds one velocity head per sampling step in the output layer."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        out = self.out_proj
        self.out_proj = torch.nn.Linear(out.in_features, STEPS * out.out_features)


def pdd_schedule(steps):
    """The cosine time grid used in training, from noise (t=1) to data (t=0)."""
    grid = torch.cos(torch.arange(129, dtype=torch.float64) * math.pi / 256)
    grid[0], grid[-1] = 1.0, 0.0
    return grid.float()[:: 128 // steps]


@torch.inference_mode()
def sample_pdd(model, conditions, latent_mask, *, initial_noise=None, seed=0, use_context_kv_cache=True, **_):
    """Each step is one conditional forward pass. Without noise given, it is drawn from the seed."""
    if initial_noise is None:
        shape = (latent_mask.shape[0], latent_mask.shape[1], model.cfg.latent_dim)
        initial_noise = draw_initial_noise(seed, shape, device=latent_mask.device, dtype=model.dtype)[0]
    x = initial_noise.float()
    context = model.project_context(conditions) if use_context_kv_cache else None
    times = pdd_schedule(STEPS).to(x.device)
    for i in range(STEPS):
        t = times[i].expand(x.shape[0]).to(model.dtype)
        out = model.velocity(x.to(model.dtype), t, conditions, latent_mask, context_kv=context)
        velocity = out.reshape(*x.shape[:2], STEPS, x.shape[2])[:, :, i].float()
        x = x + (times[i + 1] - times[i]) * velocity
    return x.to(model.dtype)


# The runtime builds the model and samples through these names, so they are replaced before it loads.
if STEPS:
    if 128 % STEPS:
        sys.exit(f"irodori_server: {STEPS} steps do not divide the 128 of the distilled time grid")
    irodori_tts.checkpoint.TextToLatentRFDiT = PDDModel
    irodori_tts.generation.sample_euler_rf_cfg = sample_pdd

if __name__ == "__main__":
    from irodori_openai_tts.__main__ import main

    main()
