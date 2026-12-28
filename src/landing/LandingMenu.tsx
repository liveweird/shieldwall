import './landing.css';

const destinations = [
  {
    title: 'Scenario setup',
    detail: 'Build your own battlefield',
    href: '/?mode=setup',
  },
  {
    title: 'Reed March',
    detail: 'Play the campaign',
    href: '/?mode=campaign',
  },
  {
    title: 'Watch CPU',
    detail: 'Observe a skirmish',
    href: '/?mode=command&arena=skirmish&spectate=1',
  },
];

export function LandingMenu() {
  return (
    <main className="landing">
      <div className="landing__frame">
        <header className="landing__header">
          <a className="landing__identity" href="/" aria-label="Shieldwall home">
            <span className="landing__crest" aria-hidden="true">
              <span />
            </span>
            <span>SHIELDWALL</span>
          </a>
        </header>

        <div className="landing__body">
          <section className="landing__choices" aria-labelledby="landing-title">
            <h1 id="landing-title">Choose your battle</h1>

            <nav className="landing__nav" aria-label="Game modes">
              <a className="landing__primary" href="/?mode=command&arena=skirmish">
                <span className="landing__primary-row">
                  <strong>Play Skirmish</strong>
                  <span aria-hidden="true">↗</span>
                </span>
                <span className="landing__primary-detail">Command your force against the CPU</span>
              </a>

              <div className="landing__other-modes">
                {destinations.map((destination) => (
                  <a className="landing__mode" href={destination.href} key={destination.title}>
                    <span className="landing__mode-text">
                      <strong>{destination.title}</strong>
                      <small>{destination.detail}</small>
                    </span>
                    <span className="landing__arrow" aria-hidden="true">
                      ↗
                    </span>
                  </a>
                ))}
              </div>
            </nav>
          </section>

          <div className="landing__map" aria-hidden="true">
            <div className="landing__map-grid" />
            <div className="landing__map-river" />
            <div className="landing__map-path" />
            <div className="landing__map-ring landing__map-ring--one" />
            <div className="landing__map-ring landing__map-ring--two" />
            <div className="landing__map-unit landing__map-unit--one">×</div>
            <div className="landing__map-unit landing__map-unit--two">×</div>
            <div className="landing__map-unit landing__map-unit--three">×</div>
          </div>
        </div>

        <footer className="landing__footer">
          <a href="/?mode=prototype">
            Graphics benchmark <span aria-hidden="true">↗</span>
          </a>
        </footer>
      </div>
    </main>
  );
}
