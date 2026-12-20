import { SITE } from "@vc/shared";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";

/** Home hero, content as on the current site (EN + HI), with the 4 headline stats. */
export function Hero() {
  const { town, district, state } = SITE.address;
  return (
    <section
      aria-labelledby="hero-title"
      className="on-dark relative isolate overflow-hidden bg-navy-950 text-white"
    >
      {/* Decorative glow + grid, pure CSS (no image request). */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(60rem_30rem_at_85%_-10%,rgb(29_99_237/0.45),transparent_60%),radial-gradient(40rem_24rem_at_0%_110%,rgb(251_191_36/0.14),transparent_60%)]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 opacity-[0.07] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:44px_44px]"
      />

      <Container className="py-16 sm:py-20 lg:py-28">
        <div className="max-w-3xl">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm font-semibold text-accent-300 ring-1 ring-white/15">
            <Icon name="mapPin" size={16} />
            {town} · {district} · {state}
          </p>

          <h1 id="hero-title" className="mt-5 text-3xl font-bold text-white sm:text-5xl lg:text-6xl">
            Welcome to <span className="text-brand-400">{SITE.name}</span>
          </h1>

          <p lang="hi" className="mt-4 font-heading text-xl font-semibold text-accent-300 sm:text-2xl">
            {`${SITE.nameHi} में आपका स्वागत है`}
          </p>

          <p className="mt-5 max-w-2xl text-lg text-white/85">{SITE.tagline}</p>
          <p lang="hi" className="mt-1 max-w-2xl text-base text-white/75">
            {SITE.taglineHi}
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button href="/computer-education" variant="accent" size="lg" rightIcon={<Icon name="arrowRight" size={18} />}>
              Explore Courses
            </Button>
            <Button href="/contact" variant="ghost-on-dark" size="lg">
              Contact Us
            </Button>
          </div>
        </div>

        <dl className="mt-12 grid grid-cols-2 gap-3 sm:gap-4 lg:mt-16 lg:grid-cols-4">
          {SITE.stats.map((s) => (
            <div key={s.label} className="flex flex-col-reverse rounded-lg bg-white/5 p-4 ring-1 ring-white/10 sm:p-5">
              <dt className="mt-1 text-sm text-white/75 sm:text-base">{s.label}</dt>
              <dd className="font-heading text-3xl font-bold text-accent-400 tabular-nums sm:text-4xl">{s.value}</dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}
