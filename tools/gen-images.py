#!/usr/bin/env python3
"""Make the sample-product photos (and the tour's presenter shot) with OpenAI's image API.

  python3 tools/gen-images.py --save-key   # once: paste your OpenAI API key (hidden), saved to ~/.config/promptlive/openai_key
  python3 tools/gen-images.py              # make every image in tools/image-prompts.json that does not exist yet
  python3 tools/gen-images.py --only makeup-8,tools/intro-host.jpg --force

Images are saved as 600x600 JPEG (products) or 720 px wide (others) with macOS `sips`.
The key never leaves this computer except in requests to api.openai.com (sent through curl's stdin, not the command line).
"""
import argparse, base64, getpass, json, os, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEY_FILE = os.path.expanduser('~/.config/promptlive/openai_key')
API = os.environ.get('OPENAI_API_BASE', 'https://api.openai.com/v1')
MODELS = ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst', 'gpt-image-2.5-flare', 'gpt-image-1.5', 'gpt-image-1']


def save_key():
    key = getpass.getpass('Paste your OpenAI API key (hidden, then Enter): ').strip()
    if len(key) > 120 and key[: len(key) // 2] == key[len(key) // 2:]:
        key = key[: len(key) // 2]  # pasted twice
    if not key.startswith('sk-'):
        sys.exit('That does not look like an OpenAI API key (it should start with sk-). Nothing saved.')
    os.makedirs(os.path.dirname(KEY_FILE), mode=0o700, exist_ok=True)
    fd = os.open(KEY_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f:
        f.write(key)
    print(f'Saved ({len(key)} characters) to {KEY_FILE}. Checking it...')
    code, body = call(key, 'GET', API + '/models')
    if code == 200:
        ids = {m['id'] for m in json.loads(body).get('data', [])}
        print('Key works. Image models on this account:', ', '.join(sorted(i for i in ids if 'image' in i)) or '(none listed)')
    else:
        print(f'OpenAI answered {code}: {body[:300]}')


def call(key, method, url, payload=None):
    cfg = f'header = "Authorization: Bearer {key}"\n'
    args = ['curl', '-sS', '-K', '-', '-X', method, url, '-w', '\n%{http_code}', '--max-time', '240']
    if payload is not None:
        args += ['-H', 'content-type: application/json', '--data-binary', '@-']
        # config and body both need stdin: put the body in a temp file instead
        tmp = tempfile.NamedTemporaryFile('w', delete=False, suffix='.json')
        json.dump(payload, tmp)
        tmp.close()
        args[-1] = '@' + tmp.name
    try:
        out = subprocess.run(args, input=cfg, capture_output=True, text=True).stdout
    finally:
        if payload is not None:
            os.unlink(tmp.name)
    body, _, code = out.rpartition('\n')
    return int(code or 0), body


def generate(key, prompt, size, model_hint):
    models = [model_hint] if model_hint else MODELS
    last = ''
    for m in models:
        payload = {'model': m, 'prompt': prompt, 'size': size, 'n': 1, 'quality': 'medium'}
        code, body = call(key, 'POST', API + '/images/generations', payload)
        if code == 200:
            d = json.loads(body)['data'][0]
            if d.get('b64_json'):
                return m, base64.b64decode(d['b64_json'])
            if d.get('url'):
                return m, subprocess.run(['curl', '-sS', d['url']], capture_output=True).stdout
        if code == 400 and "'quality'" in body.lower() or (code == 400 and 'quality' in body.lower() and 'model' not in body.lower()):
            payload.pop('quality')
            code, body = call(key, 'POST', API + '/images/generations', payload)
            if code == 200:
                return m, base64.b64decode(json.loads(body)['data'][0]['b64_json'])
        last = f'{m}: {code} {body[:240]}'
        if code in (400, 403, 404) and 'model' in body.lower():
            continue  # this model is not available on the account: try the next one
        break
    raise RuntimeError(last)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--save-key', action='store_true')
    ap.add_argument('--only', default='')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--model', default='')
    a = ap.parse_args()
    if a.save_key:
        return save_key()
    if not os.path.exists(KEY_FILE):
        sys.exit('No key yet: run  python3 tools/gen-images.py --save-key  first.')
    key = open(KEY_FILE).read().strip()
    spec = json.load(open(os.path.join(ROOT, 'tools/image-prompts.json')))
    only = [x for x in a.only.split(',') if x]
    model = a.model or None
    made = 0
    for img in spec['images']:
        out = os.path.join(ROOT, img['out'])
        if only and not any(o in img['out'] for o in only):
            continue
        if os.path.exists(out) and not a.force:
            continue
        prompt = f"{img.get('style', spec['style'])} {img['prompt']}"
        size = img.get('size', '1024x1024')
        t = time.time()
        try:
            used, data = generate(key, prompt, size, model)
        except Exception as e:  # keep going with the rest
            print(f'FAILED {img["out"]}: {e}')
            continue
        model = used  # stick with the model that worked
        raw = out + '.raw.png'
        with open(raw, 'wb') as f:
            f.write(data)
        width = '600' if size == '1024x1024' else '720'
        subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', '--resampleWidth', width, raw, '--out', out], capture_output=True)
        os.unlink(raw)
        made += 1
        print(f'ok {img["out"]}  ({used}, {time.time() - t:.0f}s, {os.path.getsize(out) // 1024} KB)')
    print(f'done: {made} image(s) made')


if __name__ == '__main__':
    main()
