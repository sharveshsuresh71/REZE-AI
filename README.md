# Reze

A personal 3D assistant. Reze lives in a 3D avatar in your browser: chat with it, and turn a photo of yourself into the avatar.

Built by **Sharvesh Suresh** ([@sharveshsuresh71](https://github.com/sharveshsuresh71)).

## What Reze does

- **Chat:** answers through Groq or Google Gemini. Choose one with `REZE_PROVIDER`.
- **Photo to 3D:** a photo goes through an open-source depth model and comes out as a textured 3D GLB model that becomes the avatar. It runs on your own computer, with no paid 3D service.
- **Avatar:** a browser 3D scene that idles, and loads your own `.glb` model.

## Quick start

Requires **Node.js 22.12+** and **Python 3.10+**.

```sh
npm ci
pip install torch transformers trimesh pillow numpy   # only for photo to 3D
cp assistant/.env.example assistant/.env              # add your Groq or Gemini key
npm run assistant
```

Open <http://localhost:5900>.

- Chat needs a key for your provider: `GROQ_API_KEY` (default) or `GEMINI_API_KEY` with `REZE_PROVIDER=gemini`.
- Photo to 3D needs the Python packages above. The first run downloads the depth model (about 100 MB).
- To test photo to 3D without the neural network, set `REZE_DEPTH_MODEL=none`. It uses brightness as a rough depth, so the result is only a placeholder.

## How photo to 3D works

1. A depth model estimates how far each part of the photo is from the camera.
2. Reze lifts the photo onto a grid whose height follows that depth.
3. The photo's colours become the model's texture, and the result is saved as a GLB.

This makes a front-facing relief, not a full 360-degree body. It's the first step toward a full model. The code is in `assistant/photo3d/make_model.py`.

## Your model library

Every model you make is kept until you delete it.

- **Add:** upload a photo and choose **Convert photo to 3D**. The new model is added to the list and becomes the avatar.
- **Switch:** pick a model in the list and press **Use as avatar**. Your choice is remembered between visits.
- **Delete:** pick a model and press **Delete**. This removes its file from `assistant/output/`.

The list is stored in `assistant/output/library.json`. To use any other `.glb`, copy it into `assistant/output/`, add an entry for it in `library.json` (`id`, `name`, `file`), and select it.

## Project layout

- `assistant/server.mjs`: the server (chat, photo to 3D, static files)
- `assistant/index.html`, `assistant/app.js`: the avatar and chat UI
- `assistant/photo3d/make_model.py`: photo to GLB pipeline
- `src/`, `companion/`, `services/`: the character editor code inherited from the original project

## Privacy

- Keys live in `assistant/.env`, which Git ignores.
- Photos and models stay on your machine in `assistant/output/`, which Git ignores. Nothing is uploaded to a 3D service.
- Only chat messages leave your machine, and only to the provider you chose (Groq or Google).

## Development

```sh
npm run assistant   # run Reze
npm run dev         # run the character editor
npm test            # test suite
```

## License

MIT. Reze was forked from an MIT-licensed project by Avetis Zakharyan. The original copyright notice is kept in [LICENSE](LICENSE), as the license requires. Third-party components have their own terms; see [LICENSES.md](LICENSES.md).
