import { useRef, useState } from 'react';

interface ScenarioLink {
  title: string;
  href: string;
  restart?: string;
}

export interface ScenarioGroup {
  title: string;
  links: ScenarioLink[];
}

export function ScenarioLibrary({
  groups,
  setupHref,
}: {
  groups: ScenarioGroup[];
  setupHref: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          setIsOpen(true);
        }}
      >
        Scenarios
      </button>
      <dialog
        className="scenario-library"
        ref={dialog}
        aria-labelledby="scenario-library-title"
        onClose={() => setIsOpen(false)}
      >
        <header>
          <h2 id="scenario-library-title">Choose a battlefield</h2>
          <form method="dialog">
            <button type="submit">Close</button>
          </form>
        </header>
        {isOpen && (
          <nav aria-label="Scenario library">
            <div className="scenario-library__modes">
              <a href={setupHref}>Scenario setup</a>
              <a href="/?mode=campaign">Reed March campaign</a>
            </div>
            {groups.map(({ title, links }) => (
              <section key={title}>
                <h3>{title}</h3>
                <ul>
                  {links.map((link) => (
                    <li key={link.href}>
                      <a href={link.href} aria-current={link.restart ? 'page' : undefined}>
                        {link.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </nav>
        )}
      </dialog>
    </>
  );
}
