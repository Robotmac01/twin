# Twin

Twin tells you whether an app leaks your API key, by running it in copies of one virtax machine that differ only in the key.

- See it: https://twin.mobin-api.workers.dev
- Track: virtax holiday hackathon, December 2026

## Check it yourself

| Claim | Proof |
|---|---|
| It works on real virtax | [The CI run](https://github.com/Robotmac01/twin/actions/workflows/ci.yml) installs virtax, tests eight apps whose behavior is known and checks every verdict |
| It names the package that leaks | The job "Own app, through the action", on [`examples/shop-bot`](examples/shop-bot) |
| The dashboard shows real recordings | [The branch `results`](https://github.com/Robotmac01/twin/tree/results), written by that run |

## Test your app

As a step in a GitHub workflow. No server, and no real key:

```yaml
jobs:
  twin:
    runs-on: ubuntu-26.04
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - uses: Robotmac01/twin@main
        with:
          run: node index.js          # does its work once and ends
          key: STRIPE_KEY             # gets fake keys
          allow: api.stripe.com       # where the key is meant to go
```

The step fails when the key leaks. The report shows what each copy sent, and where to.

On your own server, one you can wipe, with x86-64, KVM, kernel 6.17 or later, Node 22 and Go:

```bash
npm ci && npm run build
scripts/virtax-up.sh && source .virtax/env
node src/cli.ts ../my-app --key STRIPE_KEY --allow api.stripe.com -- node index.js
```

Files named `.env` are never copied. Without virtax: `npm run check && sudo npm test`.

## How it works

1. One machine gets the app and a recorder, and is captured as a virtax point while running. It has no network card, so nothing can leave it.
2. Three copies go on from that point. Two get the same fake key, the third gets another.
3. Each runs the app. The recorder answers as if it were the internet and writes down every message.
4. What is equal in the first two copies and different in the third was changed by the key.
5. All of it is done again with new keys. A suspected leak has to show in six rounds before it is called one.

Twin answers `leaks`, `no leak seen` or `cannot tell`. It never says that an app is safe.

A search for the key's text misses a key that was scrambled first, or is spelled out in message sizes or in pauses. Twin does not look for the key. It looks for what the key changes.

## What virtax does here

All in [`src/virtax-bench.ts`](src/virtax-bench.ts):

- `machine.create` with no network device, so a leak in a test is never a real one.
- `machine.capture` keeps the running machine, memory included, as a point.
- `image.point` starts each copy from the same instant, in about 40 ms. A check takes 6 to 18 copies, so this is what makes it quick.
- `machine.exec` and `machine.fs` run the app and put its files in.

`node src/noise.ts booted` is the control: the same test on machines that boot by themselves. In our run both got every verdict right, but a booted machine took 1161 ms to start and a copy 40 ms (medians).

## Limits

| Limit | What Twin says |
|---|---|
| The app encrypts under a fresh random key | `cannot tell` |
| The app refuses the recorder's certificate | `cannot tell` |
| The app waits longer than the run, or notices it is watched | `no leak seen`, wrongly |
| The key is misused at a host you allowed | `no leak seen`, wrongly |
| The app only works with real answers from a service | It gets `{}` for every request |
| Ports the recorder does not answer on, and UDP other than DNS | Not recorded |
| A pause that depends on the key by 40 ms or less | Not seen |

## Layout

| Path | What |
|---|---|
| `action.yml`, `src/cli.ts` | Test your own app |
| `src/virtax-bench.ts` | Every virtax call |
| `src/compare.ts`, `src/rounds.ts` | What counts as a leak, as noise and as proof |
| `guest/` | The recorder in every copy (Go) |
| `probes/`, `src/noise.ts` | Eight small apps with known behavior, and the test that runs them |
| `site/` | The website and dashboard |

## Credits

- Landing page layout after [Reflect](https://reflect.app). The artwork is our own.
- Dashboard cards, treemap and radar adapted from [Analytics Bento](https://21st.dev/@romanvasnev/components/analytics-bento) by vasnev.art.
- The virtax setup steps for one host follow [virtax-restore-drill](https://github.com/maziazi-labs/virtax-restore-drill) (Apache-2.0).
- Written with Claude.

Apache-2.0.
