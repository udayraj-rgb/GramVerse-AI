"""Fetch pinned public ONNX weights. Never upload user data."""
import hashlib
from pathlib import Path
import httpx

ROOT = Path(__file__).resolve().parents[1] / "model_cache"
MODELS = {
    "all-MiniLM-L6-v2": ("751bff37182d3f1213fa05d7196b954e230abad9",
                         "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1", 711661),
    "clip-vit-base-patch32": ("6b7c523703ae26e39be4b03774966f8571c7f523",
                              "0898a3facfdb27f0a041e57649b4989cfd094e4a0040d6ae75ed69917dfc7328", 2224119),
}


def download():
    for model, (revision, checksum, size) in MODELS.items():
        folder = ROOT / model
        folder.mkdir(parents=True, exist_ok=True)
        for name in ["tokenizer.json", "onnx/model_quantized.onnx"]:
            target = folder / Path(name).name
            if target.exists() and (target.stat().st_size == size if name.endswith("json")
                                    else hashlib.sha256(target.read_bytes()).hexdigest() == checksum):
                continue
            print("Installing", model, name, flush=True)
            temp = target.with_suffix(".part")
            url = f"https://huggingface.co/Xenova/{model}/resolve/{revision}/{name}"
            with httpx.stream("GET", url, follow_redirects=True, timeout=120) as response:
                if response.status_code != 200:
                    raise RuntimeError(f"Model download returned HTTP {response.status_code}")
                with temp.open("wb") as out:
                    for chunk in response.iter_bytes():
                        out.write(chunk)
            if name.endswith("onnx") and hashlib.sha256(temp.read_bytes()).hexdigest() != checksum:
                raise ValueError(f"Unexpected checksum for {model}")
            if name.endswith("json") and temp.stat().st_size != size:
                raise ValueError(f"Unexpected tokenizer size for {model}")
            temp.replace(target)


if __name__ == "__main__":
    download()
