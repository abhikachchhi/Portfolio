import React from 'react';
import { createRoot } from 'react-dom/client';
import Galaxy from './Galaxy';
import './styles.css';

function Portfolio() {
  return (
    <div className="portfolio" id="top">
      <div className="sky" aria-hidden="true">
        <Galaxy
          density={0.3}
          glowIntensity={0.15}
          starSize={0.6}
          flareIntensity={0.3}
          starColors={['#b7a5ff', '#e0d8ff', '#a6b9e8']}
          starSpeed={0.12}
          rotationSpeed={0.015}
          dpr={1}
          intro={false}
          mouseRepulsion
          clickWarp
        />
      </div>

      <div className="shell">
        <header className="site-header">
          <a className="wordmark" href="#top">
            <span className="wordmark-star" aria-hidden="true">✦</span>
            Abhi
          </a>
          <nav aria-label="Main navigation">
            <a href="#about">About</a>
            <a href="#work">Work</a>
          </nav>
        </header>

        <main>
          <section className="intro" id="about" aria-labelledby="intro-title">
            <p className="role">Software developer</p>
            <h1 id="intro-title">Hi, I’m Abhi<span>.</span></h1>
            <p className="bio">I build for the web and enjoy making complex things feel simple.</p>
          </section>

          <section className="work" id="work" aria-labelledby="work-title">
            <h2 id="work-title">Selected work</h2>
            <details className="project">
              <summary>
                <span className="project-title">This portfolio</span>
                <span className="project-tools">React · WebGL</span>
                <span className="project-icon" aria-hidden="true"></span>
              </summary>
              <p>A single-page site with an interactive starfield powered by Galaxy from React Bits.</p>
            </details>
          </section>
        </main>

        <footer className="site-footer">
          <span>Abhi</span>
          <a href="#top">Back to top <span aria-hidden="true">↑</span></a>
        </footer>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Portfolio />);
