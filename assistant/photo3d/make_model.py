#!/usr/bin/env python3
"""Turn one photo into a textured 3D relief model (GLB).

Pipeline (all open source, runs locally):
  1. Estimate depth from the photo with an open depth model
     (Depth Anything V2 via Hugging Face transformers, Apache-2.0).
  2. Lift the photo onto a dense grid whose height comes from the depth map.
  3. Colour each vertex from the photo and export a GLB with trimesh.

This produces a front-facing relief, not a full 360-degree body. It is a
starting point for the avatar. Use --depth-model none to run without a
neural network (uses image brightness as a rough depth; for testing).

Usage:
  python make_model.py photo.jpg out.glb
  python make_model.py photo.jpg out.glb --depth-model none --size 192
"""

import argparse
import sys

import numpy as np
from PIL import Image


def estimate_depth(image: Image.Image, model_id: str) -> np.ndarray:
    """Return a depth map in [0, 1] where 1 is closest to the camera."""
    if model_id == "none":
        gray = np.asarray(image.convert("L"), dtype=np.float32) / 255.0
        return gray

    try:
        from transformers import pipeline
    except ImportError:
        sys.exit(
            "transformers is not installed. Run: pip install torch transformers\n"
            "Or pass --depth-model none to test without a neural network."
        )

    estimator = pipeline("depth-estimation", model=model_id)
    depth = np.asarray(estimator(image)["depth"], dtype=np.float32)
    depth = (depth - depth.min()) / max(depth.max() - depth.min(), 1e-6)
    # Depth Anything outputs relative inverse depth: larger values are closer.
    return depth


def build_mesh(image: Image.Image, depth: np.ndarray, size: int, scale: float):
    import trimesh

    rgb = image.convert("RGB").resize((size, size), Image.BILINEAR)
    colors = np.asarray(rgb, dtype=np.uint8)
    d = np.asarray(
        Image.fromarray((depth * 255).astype(np.uint8)).resize((size, size), Image.BILINEAR),
        dtype=np.float32,
    ) / 255.0

    xs, ys = np.meshgrid(np.linspace(-0.5, 0.5, size), np.linspace(0.5, -0.5, size))
    zs = (d - 0.5) * scale
    vertices = np.stack([xs, ys, zs], axis=-1).reshape(-1, 3)
    vertex_colors = np.concatenate(
        [colors.reshape(-1, 3), np.full((size * size, 1), 255, np.uint8)], axis=1
    )

    idx = np.arange(size * size).reshape(size, size)
    a = idx[:-1, :-1].ravel()
    b = idx[:-1, 1:].ravel()
    c = idx[1:, :-1].ravel()
    e = idx[1:, 1:].ravel()
    faces = np.concatenate([np.stack([a, c, b], 1), np.stack([b, c, e], 1)])

    mesh = trimesh.Trimesh(vertices=vertices, faces=faces, vertex_colors=vertex_colors, process=False)
    mesh.fix_normals()
    return mesh


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("photo")
    parser.add_argument("output")
    parser.add_argument("--depth-model", default="depth-anything/Depth-Anything-V2-Small-hf",
                        help="Hugging Face depth model id, or 'none' for brightness depth")
    parser.add_argument("--size", type=int, default=256, help="grid resolution per side")
    parser.add_argument("--scale", type=float, default=0.3, help="relief depth in model units")
    args = parser.parse_args()

    image = Image.open(args.photo)
    depth = estimate_depth(image, args.depth_model)
    mesh = build_mesh(image, depth, args.size, args.scale)
    mesh.export(args.output)
    print(f"wrote {args.output} ({len(mesh.vertices)} vertices, {len(mesh.faces)} faces)")


if __name__ == "__main__":
    main()
