import { useEffect, useState } from 'react';
import { HeroSection } from './components/HeroSection';
import { AboutSection } from './components/AboutSection';
import { ProjectsSection } from './components/ProjectsSection';
import { PortfolioSection } from './components/PortfolioSection';
import { SkillsSection } from './components/SkillsSection';
import { ExperienceSection } from './components/ExperienceSection';
import { ContactSection } from './components/ContactSection';
import { AdminUploadPage } from './components/AdminUploadPage';

function isUploadRoute(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hash = window.location.hash.replace(/^#/, '').replace(/\/+$/, '').toLowerCase();
  return path === '/upload' || path === '/admin' || hash === '/upload' || hash === '/admin';
}

function App() {
  const [showAdmin, setShowAdmin] = useState<boolean>(() => isUploadRoute());

  useEffect(() => {
    const syncRoute = () => setShowAdmin(isUploadRoute());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);

    // If user visits /portfolio directly, scroll to the #portfolio section
    const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    if (path === '/portfolio') {
      setTimeout(() => {
        document.getElementById('portfolio')?.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    }

    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  if (showAdmin) {
    return <AdminUploadPage />;
  }

  return (
    <div className="w-full min-h-screen bg-black text-[#E8DFD8] selection:bg-[#B0121A] selection:text-white">
      <HeroSection />
      <AboutSection />
      <ProjectsSection />
      <PortfolioSection />
      <SkillsSection />
      <ExperienceSection />
      <ContactSection />
    </div>
  );
}

export default App;
