import { useState } from 'react'
import { ArrowRight, Box, Boxes, Globe, Link2, MousePointerClick, Play, Puzzle, Gauge, Sun, Undo2, Check, X, Workflow, Crosshair, PersonStanding, FileCode } from 'lucide-react'
import { DitherCountUp } from 'dither-kit/DitherCountUp'
import { DitherTicker } from 'dither-kit/DitherTicker'
import { HeroBackground } from '@/components/hero-background'
import { GradientBorder } from '@/components/gradient-border'
import { GradientText } from '@/components/gradient-text'
import { RetroGrid } from '@/components/dithercn/retro-grid'
import { BarChart } from '@/components/dithercn/bar-chart'
import { DitherButton } from '@/components/dithercn/dither-button'
import { ScrambleText } from '@/components/dithercn/scramble-text'
import { DitherCard } from '@/components/dithercn/dither-card'
import { Lighthouse } from '@/components/asciicn/lighthouse'
import { TerminalWindow, type TerminalStep } from '@/components/asciicn/terminal-window'
import { KbdShortcut } from '@/components/asciicn/kbd-shortcut'
import { AsciiBadge } from '@/components/asciicn/ascii-badge'
import { bundle } from './bundle'

const repo = 'https://github.com/arjunkshah12345-hash/strata-engine'
const editor = `${import.meta.env.BASE_URL}editor/`

function Logo({ className = 'size-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 30 30" fill="currentColor" className={className} aria-hidden>
      <path d="M1 11 15 3 29 11 15 19ZM1 16l3-1.8 11 6.2 11-6.2 3 1.8-14 8ZM1 21l3-1.8 11 6.2 11-6.2 3 1.8-14 8Z" />
    </svg>
  )
}

function Github({ className = 'size-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  )
}

function Nav() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/5 bg-background/70 backdrop-blur-xl">
      <nav className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-6">
        <a href="#top" className="flex items-center gap-2.5 text-[17px] font-semibold tracking-tight">
          <Logo className="size-6 text-primary" /> Strata
        </a>
        <div className="hidden items-center gap-7 text-sm text-muted-foreground md:flex">
          <a className="transition hover:text-foreground" href="#features">Features</a>
          <a className="transition hover:text-foreground" href="#templates">Templates</a>
          <a className="transition hover:text-foreground" href="#compare">Compare</a>
          <a className="transition hover:text-foreground" href="#share">Share</a>
          <a className="transition hover:text-foreground" href="#start">Get started</a>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <a href={repo} className="hidden items-center gap-2 text-sm text-muted-foreground transition hover:text-foreground sm:flex">
            <Github className="size-4" /> Source
          </a>
          <DitherButton asChild size="sm" color="green">
            <a href={editor}>Open editor <ArrowRight /></a>
          </DitherButton>
        </div>
      </nav>
    </header>
  )
}

const heroShots = [
  { id: 'close', file: 'valley.jpg', label: 'Pier close-up', alt: 'Strata Valley at golden hour: sculpted hills, river and bridge, ruin crypt, birch forest, god-ray fog, and a patrolling guard' },
  { id: 'wide', file: 'valley-wide.jpg', label: 'Valley wide', alt: 'Strata Valley establishing shot: whole island, wooden pier, forests, reflective water, adventurer on the deck, and snow-capped mountain ranges at sunset' },
] as const

function Hero() {
  const [live, setLive] = useState(false)
  const [shotId, setShotId] = useState<(typeof heroShots)[number]['id']>('close')
  const shot = heroShots.find((entry) => entry.id === shotId) ?? heroShots[0]
  const shotUrl = `${import.meta.env.BASE_URL}shots/${shot.file}`
  return (
    <HeroBackground
      id="top"
      kind="mesh"
      colors={['#0d2f2a', '#14574a', '#3b2a10', '#141d36']}
      background="#0b0d10"
      speed={0.5}
      className="min-h-0 px-6 pt-36 pb-10"
    >
      <AsciiBadge tone="ok" shape="square" dot>v0.3 · MIT licensed · runs in your browser</AsciiBadge>
      <h1 className="mt-7 max-w-4xl text-5xl leading-[1.02] font-semibold tracking-[-0.035em] text-balance sm:text-7xl">
        The game engine that{' '}
        <GradientText kind="linear-flow" colors={['#67e2bd', '#b8ffe9', '#ffb03a']} className="inline">opens in a tab.</GradientText>
      </h1>
      <p className="mt-6 max-w-2xl text-lg leading-relaxed text-pretty text-foreground/75">
        Strata is an open-source 3D level editor and game runtime. Build a world, give it rules, press Play,
        and send it to anyone as a link. No installer, no launcher, no royalties.
      </p>
      <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
        <DitherButton asChild size="lg" color="green">
          <a href={editor}><Box /> Open the editor</a>
        </DitherButton>
        <DitherButton asChild size="lg" variant="outline">
          <a href={repo}><Github /> Read the source</a>
        </DitherButton>
      </div>
      <GradientBorder kind="linear-flow" colors={['#67e2bd', '#ffb03a', '#4d7cff', '#67e2bd']} borderWidth={1.5} radius={20} className="mt-16 w-full max-w-5xl">
        <div className="relative aspect-[16/9] overflow-hidden rounded-[19px] bg-[#0b0d10] shadow-[0_40px_120px_-30px_rgba(103,226,189,0.35)]">
          {live ? (
            <iframe title="Strata Valley, playable flagship demo" src={`${editor}#play&template=valley`} className="absolute inset-0 size-full" allow="fullscreen" />
          ) : (
            <button onClick={() => setLive(true)} className="group absolute inset-0 size-full cursor-pointer">
              <img key={shot.file} src={shotUrl} alt={shot.alt} className="size-full object-cover transition duration-700 group-hover:scale-[1.02]" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
              <span className="absolute inset-0 m-auto flex h-14 w-max items-center gap-3 rounded-full bg-primary px-7 font-semibold text-primary-foreground shadow-2xl transition group-hover:scale-105">
                <Play className="size-5 fill-current" /> Play Strata Valley
              </span>
              <span className="absolute bottom-5 left-6 text-left text-sm text-white/80">Live engine, not a video. Third person, HUD, blueprints, enemy patrol, particles, and the new grade stack.</span>
            </button>
          )}
        </div>
      </GradientBorder>
      <div className="mt-4 flex w-full max-w-5xl flex-wrap items-center justify-center gap-3">
        {heroShots.map((entry) => (
          <GradientBorder
            key={entry.id}
            kind="linear-flow"
            colors={shotId === entry.id ? ['#67e2bd', '#ffb03a', '#4d7cff'] : ['#2a3238', '#2a3238', '#2a3238']}
            borderWidth={1}
            radius={12}
            className="shrink-0"
          >
            <button
              type="button"
              onClick={() => setShotId(entry.id)}
              className="flex items-center gap-3 rounded-[11px] bg-[#0b0d10]/90 px-2 py-2 text-left transition hover:bg-[#12151a]"
            >
              <img src={`${import.meta.env.BASE_URL}shots/${entry.file}`} alt="" className="size-14 rounded-md object-cover" />
              <span className="pr-2 text-xs font-medium text-foreground/80">{entry.label}</span>
            </button>
          </GradientBorder>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">{['W', 'A', 'S', 'D'].map((key) => <KbdShortcut key={key} keys={key} size="sm" />)} <span className="ml-1">move</span></span>
        <span className="flex items-center gap-2"><KbdShortcut keys="Space" size="sm" /> jump</span>
        <span className="flex items-center gap-2"><KbdShortcut keys="Shift" size="sm" /> run</span>
        <span className="flex items-center gap-2"><KbdShortcut keys="R" size="sm" /> restart</span>
      </div>
    </HeroBackground>
  )
}

const tickerItems = ['Strata Valley', 'Physical sky', 'Blueprints', 'Game variables', 'HUD widgets', 'Enemy patrol', 'Particles', 'Project templates', 'Content browser', 'HTML export', 'Third person', 'Hitscan targets', 'Play-in-editor', 'Jump pads', 'Collectibles', 'Undo / redo', 'Share links', 'Adaptive quality', 'MIT']

const features = [
  { icon: Gauge, title: 'Rigid-body simulation', body: 'Roll a ball down a ramp into a stack of crates. Set mass, friction and bounce, then pause, step one frame or keep the resulting transforms.', glow: 'top-right' as const },
  { icon: Globe, title: 'Sculpt the ground', body: 'Raise a ridge, smooth a slope or flatten a building site. The terrain you paint becomes the surface you walk on.', glow: 'top-right' as const },
  { icon: Box, title: 'Bring your own models', body: 'Drop a self-contained GLB onto the ground, choose an animation clip and preview it in the scene. Export JSON to take the model with you.', glow: 'top-right' as const },
  { icon: Boxes, title: 'A real editor', body: 'Outliner with parenting, multi-select, group gizmos, copy and paste, saved prefabs, camera bookmarks, grid snapping, 100-step undo, duplicate, and frame selection.', glow: 'top-right' as const },
  { icon: Play, title: 'Play-in-editor', body: 'Press P and you are in the level. A Player Start chooses first or third person. Mouse look, jumping, gravity, collision, and moving platforms are included. Press Esc and you are back where you were.', glow: 'top-right' as const },
  { icon: Puzzle, title: 'Behaviors, not boilerplate', body: 'Tick Spin, Bob, Collectible, JumpPad, Hazard, or Target on any actor. Touch picks up collectibles. A click in first person clears targets. Strata keeps score, times the run, and calls the finish.', glow: 'top-right' as const },
  { icon: Workflow, title: 'Blueprint graphs', body: 'Each actor can store a node graph: On Start, On Tick, On Key, On Collision, and On Player Caught, then Move, Rotate, Set Position, Apply Impulse, Play Sound, Spawn, Destroy, Print, set a variable, or load a level, plus a little math. A project holds up to 12 levels. The graph is saved in the scene and runs in Play and in exported HTML, beside the JavaScript snippet. It is not Unreal’s Blueprint VM.', glow: 'top-right' as const },
  { icon: Crosshair, title: 'Four projects that play', body: 'Empty, a first-person arena with six click-to-clear targets, a third-person platformer, and a physics playground. The arena and playground also include a small blueprint. There is no weapon model or ammo. Add an Enemy from the asset browser when you want patrol and chase.', glow: 'top-right' as const },
  { icon: FileCode, title: 'One HTML file', body: 'Export HTML inlines the runtime and the scene. The file plays with no server and no editor. Models and audio are embedded, so it can be large. It is not a desktop or console build. Share links still stop at 750,000 compressed bytes.', glow: 'top-right' as const },
  { icon: Sun, title: 'Light that moves', body: 'A physical sky with a sun you drag through the day, stars at night, fog, ACES tone mapping, soft shadows, animated water and bloom on anything emissive.', glow: 'top-right' as const },
  { icon: Link2, title: 'Scenes are links', body: 'The whole scene is compressed into the URL. Share an editable copy or a play-only link you can drop in an iframe. Nothing is uploaded anywhere.', glow: 'top-right' as const },
  { icon: Gauge, title: 'Scales to the hardware', body: 'Epic, High and Low presets. Strata spots software GPUs and lowers quality on its own when the frame rate drops, so it stays playable on a school laptop.', glow: 'top-right' as const },
]

function Features() {
  return (
    <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-28">
      <ScrambleText as="p" trigger="in-view" mode="glyphs" className="font-mono text-sm text-primary">// inside v0.3</ScrambleText>
      <a className="mt-4 inline-block text-primary underline underline-offset-4" href={`${editor}#template=laboratory`}>Open Physics Lab →</a>
      <h2 className="mt-4 max-w-3xl text-4xl font-semibold tracking-[-0.03em] text-balance sm:text-5xl">An engine you can read in an afternoon and ship a level with tonight.</h2>
      <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(({ icon: Icon, title, body, glow }) => (
          <DitherCard key={title} glow={glow} reach={150} color="green" strength={0.35} className="rounded-2xl border border-white/8 bg-card p-7">
            <div className="relative z-10">
              <span className="grid size-11 place-items-center rounded-xl border border-primary/25 bg-background/80"><Icon className="size-5 text-primary" /></span>
              <h3 className="mt-5 text-lg font-semibold tracking-tight">{title}</h3>
              <p className="mt-2 rounded-md bg-card/85 text-[15px] leading-relaxed text-muted-foreground">{body}</p>
            </div>
          </DitherCard>
        ))}
      </div>
    </section>
  )
}

const stats = [
  { to: 0, label: 'bytes to install', suffix: '' },
  { to: 18, label: 'prefabs in the asset browser', suffix: '' },
  { to: 6, label: 'gameplay behaviors', suffix: '' },
  { to: 60, label: 'physics steps per simulated second', suffix: '' },
]

const projects = [
  { href: `${editor}#template=empty`, title: 'Empty', body: 'A Player Start on the island. Press Play and walk.', icon: Box },
  { href: `${editor}#template=arena`, title: 'First Person Shooter arena', body: 'Six targets. Click to hitscan them. One spins from a blueprint. No weapon or ammo.', icon: Crosshair },
  { href: `${editor}#template=platformer`, title: 'Third Person platformer', body: 'A third-person pawn, platforms, coins, a jump pad, and a hazard.', icon: PersonStanding },
  { href: `${editor}#template=playground`, title: 'Physics playground', body: 'Dynamic crates and spheres. Push them, or click to shove them. One sphere launches from an On Start blueprint.', icon: Gauge },
]

function Templates() {
  return (
    <section id="templates" className="mx-auto max-w-6xl scroll-mt-24 px-6 pb-8">
      <ScrambleText as="p" trigger="in-view" mode="glyphs" className="font-mono text-sm text-primary">// new project</ScrambleText>
      <h2 className="mt-4 max-w-3xl text-4xl font-semibold tracking-[-0.03em] text-balance sm:text-5xl">Start from a scene that already plays.</h2>
      <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
        <a className="text-primary underline underline-offset-4" href={`${editor}#template=valley`}>Strata Valley</a> is the flagship sample: third-person pawn, variables, HUD, particles, an enemy, and blueprint graphs in one golden-hour valley scene. Beacon Island, Sky Course, and Physics Lab stay in the menu. These four are the new-project set.
      </p>
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {projects.map(({ href, title, body, icon: Icon }) => (
          <a key={title} href={href} className="rounded-2xl border border-white/8 bg-card p-6 transition hover:border-primary/40">
            <Icon className="size-5 text-primary" />
            <h3 className="mt-4 text-lg font-semibold tracking-tight">{title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{body}</p>
          </a>
        ))}
      </div>
    </section>
  )
}

function Stats() {
  return (
    <section className="border-y border-white/6 bg-card/40">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-px px-6 lg:grid-cols-4">
        {stats.map(({ to, label }) => (
          <div key={label} className="py-12 pr-6">
            <div className="dither-kit font-mono text-5xl font-medium tracking-tight text-foreground">
              <DitherCountUp to={to} duration={1400} />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

const rows: [string, string | boolean, string | boolean][] = [
  ['License', 'MIT: fork it, sell it, no royalties', 'Proprietary EULA, 5% royalty past $1M gross'],
  ['Install', 'None. It is a web page', 'Launcher plus a multi-gigabyte download'],
  ['Time to first scene', 'Seconds', 'Minutes to hours'],
  ['Share a level', 'Copy a link', 'Package and upload a build'],
  ['Embed a playable level in a web page', true, false],
  ['Blueprint graphs on actors', 'Events, variables, level loads, and math. Strata Valley ships three graphs in the hero demo', 'Full Blueprint virtual machine'],
  ['Third-person character mesh', 'Capsule pawn in Play (see Strata Valley)', 'Skeletal meshes, animation blueprints, IK'],
  ['Standalone export', 'One HTML file with the runtime inlined', 'Cooked game build'],
  ['Read the whole engine source in one sitting', true, false],
  ['Nanite, Lumen, MetaHumans, AAA scale', false, true],
]

function Compare() {
  return (
    <section id="compare" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-28">
      <ScrambleText as="p" trigger="in-view" mode="glyphs" className="font-mono text-sm text-accent">// honest comparison</ScrambleText>
          <h2 className="mt-4 max-w-3xl text-4xl font-semibold tracking-[-0.03em] text-balance sm:text-5xl">What fits in a browser?</h2>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
            Strata is built for small 3D levels you can edit and share in a browser. It doesn’t match Unreal’s rendering, world streaming or production tooling.
          </p>
      <div className="mt-12 grid items-stretch gap-6 lg:grid-cols-[1.15fr_1fr]">
          <div className="overflow-hidden rounded-2xl border border-white/8">
            <table className="w-full text-left text-[14px]">
              <thead className="bg-card text-muted-foreground">
                <tr><th className="px-4 py-3 font-medium"></th><th className="px-4 py-3 font-medium text-primary">Strata</th><th className="px-4 py-3 font-medium">Unreal Engine 5</th></tr>
              </thead>
              <tbody>
                {rows.map(([label, ours, theirs]) => (
                  <tr key={label} className="border-t border-white/6">
                    <td className="px-4 py-3 text-foreground/90">{label}</td>
                    {[ours, theirs].map((value, index) => (
                      <td key={index} className="px-4 py-3 text-muted-foreground">
                        {typeof value === 'boolean' ? (value ? <Check className="size-4 text-primary" /> : <X className="size-4 text-white/30" />) : value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="rounded-2xl border border-white/8 bg-card p-6">
            <p className="text-sm font-medium">The entire engine, by bundle chunk</p>
            <p className="mt-1 text-sm text-muted-foreground">Approximate v0.3 editor download including physics: {bundle.reduce((sum, chunk) => sum + chunk.kb, 0)} KB gzipped.</p>
            <div className="mt-6">
              <BarChart data={bundle} x={(chunk) => chunk.name} series={[{ label: 'KB gzipped', value: (chunk) => chunk.kb, color: 'green' }]} height={260} highlight="max" axes tooltip format={(value: number) => `${value} KB`} />
            </div>
          </div>
      </div>
    </section>
  )
}

function Share() {
  return (
    <section id="share" className="relative isolate scroll-mt-16 overflow-hidden border-y border-white/6">
      <Lighthouse className="absolute inset-y-0 right-0 -z-10 h-full w-full lg:w-[68%]" intensity={1} stars clouds />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-background from-30% via-background/70 via-50% to-transparent" />
      <div className="mx-auto max-w-6xl px-6 py-32">
        <ScrambleText as="p" trigger="in-view" mode="glyphs" className="font-mono text-sm text-primary">// #play&amp;scene=xZlNjxpHEIb_…</ScrambleText>
        <h2 className="mt-4 max-w-xl text-4xl font-semibold tracking-[-0.03em] text-balance sm:text-5xl">Share a playable link.</h2>
        <p className="mt-5 max-w-lg text-lg leading-relaxed text-muted-foreground">
          Strata compresses small scenes into the URL fragment. Send an editable copy or a play-only link. Larger scenes, and anything you want to play without the editor, can be a JSON file or one standalone HTML file. The HTML file inlines the runtime and the scene. It is not a native build, and share links still stop at 750,000 compressed bytes.
        </p>
        <ul className="mt-8 grid max-w-lg gap-3 text-[15px] text-foreground/85">
          <li className="flex gap-3"><Link2 className="mt-0.5 size-4 shrink-0 text-primary" /> Editor links open a full, editable copy</li>
          <li className="flex gap-3"><MousePointerClick className="mt-0.5 size-4 shrink-0 text-primary" /> Play links hide the editor and go straight to the game</li>
          <li className="flex gap-3"><Globe className="mt-0.5 size-4 shrink-0 text-primary" /> Drop either into an iframe on any site, like the one at the top of this page</li>
          <li className="flex gap-3"><Undo2 className="mt-0.5 size-4 shrink-0 text-primary" /> Export JSON, or one HTML file that plays on its own</li>
        </ul>
      </div>
    </section>
  )
}

const script: TerminalStep[] = [
  { kind: 'command', text: `git clone ${repo.replace('https://', '')}` },
  { kind: 'output', text: "Cloning into 'strata-engine'...", tone: 'muted' },
  { kind: 'command', text: 'cd strata-engine && npm install' },
  { kind: 'progress', label: 'installing', duration: 1600 },
  { kind: 'output', text: 'added 160 packages in 9s', tone: 'muted' },
  { kind: 'command', text: 'npm run dev' },
  { kind: 'task', text: 'starting vite', duration: 900, result: 'ok', done: 'ready in 210 ms' },
  { kind: 'output', text: '➜  Editor:  http://localhost:5173/editor/', tone: 'ok' },
  { kind: 'wait', duration: 2600 },
]

const shortcuts: [string, string][] = [['W', 'Move'], ['E', 'Rotate'], ['R', 'Scale'], ['X', 'World / local'], ['F', 'Frame selection'], ['Mod+C', 'Copy'], ['Mod+V', 'Paste'], ['Mod+D', 'Duplicate'], ['1–9', 'Camera bookmarks'], ['Delete', 'Delete actor'], ['P', 'Play / stop']]

function Start() {
  return (
    <section id="start" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-28">
      <ScrambleText as="p" trigger="in-view" mode="glyphs" className="font-mono text-sm text-primary">// get started</ScrambleText>
      <h2 className="mt-4 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">Hack on the engine itself.</h2>
      <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
        Start in <code className="font-mono text-foreground">src/engine</code>. The editor, runtime, terrain, GLB loader and Rapier simulation are separate TypeScript modules. <code className="font-mono text-foreground">npm run test:e2e</code> runs Chrome smoke tests against the production build: every template (including Strata Valley) plays cleanly, blueprint Print, share links, HTML export, undo, clearing the arena, Sky Course jump pad, terrain sculpt, GLB/audio import, enemy patrol/chase, sky cycle, touch pads, editor chrome, stress FPS, and landing copy. It needs system Chrome and an existing <code className="font-mono text-foreground">playwright-core</code>. <code className="font-mono text-foreground">npm install</code> does not download Playwright.
      </p>
      <div className="mt-12 grid gap-8 lg:grid-cols-[1.25fr_1fr]">
        <TerminalWindow script={script} title="~/code" loop rows={12} className="min-h-[340px]" />
        <div className="rounded-2xl border border-white/8 bg-card p-6">
          <p className="text-sm font-medium">Keyboard first</p>
          <dl className="mt-5 grid gap-3.5">
            {shortcuts.map(([keys, label]) => (
              <div key={keys} className="flex items-center justify-between gap-4 text-sm">
                <dt className="text-muted-foreground">{label}</dt>
                <dd><KbdShortcut keys={keys} size="sm" /></dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  )
}

function Finale() {
  return (
    <section className="relative isolate overflow-hidden border-t border-white/6">
      <RetroGrid className="absolute inset-0 -z-10 size-full" horizon={0.66} sun={0.55} columns={18} />
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_50%_45%_at_50%_40%,var(--background)_35%,transparent)]" />
      <div className="mx-auto flex max-w-3xl flex-col items-center px-6 py-40 text-center">
        <Logo className="size-12 text-primary" />
        <h2 className="mt-8 text-4xl font-semibold tracking-[-0.03em] text-balance sm:text-6xl">Build a world before your coffee cools.</h2>
        <p className="mt-5 text-lg text-foreground/75">Free forever. MIT licensed. Pull requests welcome.</p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <DitherButton asChild size="lg" color="green"><a href={editor}><Box /> Open the editor</a></DitherButton>
          <DitherButton asChild size="lg" variant="outline"><a href={repo}><Github /> Star on GitHub</a></DitherButton>
        </div>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t border-white/6">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-10 text-sm text-muted-foreground sm:flex-row sm:items-center">
        <span className="flex items-center gap-2 text-foreground"><Logo className="size-5 text-primary" /> Strata Engine</span>
        <span>MIT License</span>
        <span className="sm:ml-auto">
          Built with <a className="underline-offset-4 hover:underline" href="https://threejs.org">three.js</a>,{' '}
          <a className="underline-offset-4 hover:underline" href="https://asciicn.dev">asciicn</a>,{' '}
          <a className="underline-offset-4 hover:underline" href="https://dithercn.dev">dithercn</a>,{' '}
          <a className="underline-offset-4 hover:underline" href="https://www.npmjs.com/package/dither-kit">dither-kit</a> and{' '}
          <a className="underline-offset-4 hover:underline" href="https://gradients.sh">gradients.sh</a>
        </span>
      </div>
    </footer>
  )
}

export function App() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <div className="dither-kit border-y border-white/6 bg-card/30 py-4 font-mono text-sm text-muted-foreground">
          <DitherTicker items={tickerItems} speed={40} gap={40} ariaLabel="Strata features" />
        </div>
        <Features />
        <Templates />
        <Stats />
        <Compare />
        <Share />
        <Start />
        <Finale />
      </main>
      <Footer />
    </>
  )
}
