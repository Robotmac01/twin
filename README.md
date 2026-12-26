# Twin

Twin tells you whether an app leaks your secrets, by running it in copies of one virtax machine that differ only in the secret.

Built for the virtax holiday hackathon, December 2026. **Status: first test. The result on real virtax decides whether the rest is built.**

## How it works

1. One machine is prepared and captured as a virtax point. It has no network card, so nothing can leave it.
2. Three copies start from that point. Two get the same fake API key, the third gets another.
3. Each runs the app. A recorder inside answers as if it were the internet and writes down every message.
4. A part of a message that is equal in the first two copies and different in the third was changed by the secret.
5. All of it is done again with new secrets. A suspected leak has to show in six rounds before it is called one.

Twin answers `leaks`, `no leak seen` or `cannot tell`. It never says that an app is safe.

## Run it

On a server you can wipe, with x86-64, KVM, kernel 6.17 or later, Node 22 and Go:

```bash
npm ci && npm run build
scripts/virtax-up.sh && source .virtax/env
node src/noise.ts forked    # copies of one running machine
node src/noise.ts booted    # the control: machines that boot by themselves
```

Without virtax: `npm run check && sudo npm test`.

## Known limits

| Limit | What Twin says |
|---|---|
| The app encrypts under a fresh random key | `cannot tell` |
| The app refuses the recorder's certificate | `cannot tell` |
| The app waits longer than the run, or notices it is watched | `no leak seen`, wrongly |
| The app connects to a port the recorder does not answer on, or sends UDP other than DNS | Not recorded yet |
| A pause that depends on the secret by 40 ms or less | Not seen |

## Layout

| Path | What |
|---|---|
| `src/virtax-bench.ts` | Every virtax call: create, exec, fs, capture, copies from the point |
| `src/compare.ts` | What counts as a leak, as noise, and as proof |
| `guest/` | The recorder that runs in every copy (Go) |
| `probes/` | Seven small apps whose behavior is known |
| `src/noise.ts` | Runs all of them and checks each verdict |

## Credits

- Landing page layout after [Reflect](https://reflect.app). The artwork is our own.
- Dashboard cards, treemap and radar adapted from [Analytics Bento](https://21st.dev/@romanvasnev/components/analytics-bento) by vasnev.art.
- The virtax setup steps for one host follow [virtax-restore-drill](https://github.com/maziazi-labs/virtax-restore-drill) (Apache-2.0).
- Written with Claude.

Apache-2.0.
