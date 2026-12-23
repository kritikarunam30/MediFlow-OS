import { useNavigate } from "react-router-dom";
import DemoLogin from "../components/DemoLogin.jsx";
import ParticleCanvas from "../components/ParticleCanvas.jsx";

const WORKSPACE_CARDS = [
  {
    title: "Admin Workspace",
    subtitle: "Queues, forecasts & accounts",
    icon: "shield_with_heart",
    features: [
      "Queue and department status",
      "Demand forecast on synthetic data"
    ],
    to: "/admin/login",
  },
  {
    title: "Doctor Workspace",
    subtitle: "Patients, calendar & notes",
    icon: "stethoscope",
    iconFilled: true,
    features: [
      "AI-drafted consultation notes",
      "Records of your own patients"
    ],
    to: "/doctor/login",
  },
  {
    title: "Patient Workspace",
    subtitle: "Appointments & health report",
    icon: "person_pin_circle",
    features: [
      "Book, move or cancel visits",
      "Prescriptions and lab results"
    ],
    to: "/patient/login",
  },
];

const Home = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden font-body-md text-body-md">
      <ParticleCanvas />

      {/* TopAppBar */}
      <header
        id="main-header"
        className="relative z-10 flex justify-between items-center w-full px-6 md:px-margin-desktop py-4 bg-surface-bright border-b border-white/5"
      >
        <div className="font-display-lg text-[24px] md:text-display-lg font-bold text-primary tracking-tighter">
          MediFlow OS
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-grow flex flex-col items-center justify-end px-6 md:px-margin-desktop relative pt-10 pb-12">
        {/* Hero Section */}
        <section id="hero-section" className="text-center mb-8 max-w-4xl mt-auto">
          <h1 className="font-display-lg text-display-lg text-primary mb-2">
            MediFlow OS
          </h1>
          <h2 className="font-headline-lg text-headline-lg text-secondary mb-4">
            Hospital workflows in one place
          </h2>
          <p className="font-body-md text-body-md text-on-surface-variant max-w-2xl mx-auto opacity-80">
            One app for hospital admins, doctors and patients. A demonstration project that uses
            fictional data only and is not for real medical use.
          </p>
        </section>

        <DemoLogin className="relative mb-8 w-full max-w-5xl text-center" />

        {/* Workspace Selection UI (Curved Glassmorphic Cards) */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter items-stretch w-full max-w-5xl">
          {WORKSPACE_CARDS.map((card) => (
            <button
              type="button"
              key={card.title}
              onClick={() => navigate(card.to)}
              className="glass-panel p-6 rounded-xl flex flex-col items-center text-center glow-hover transition-all duration-500 cursor-pointer group h-full"
            >
              <div className="w-14 h-14 rounded-full bg-surface-variant flex items-center justify-center mb-4 group-hover:bg-primary-container/20 transition-colors">
                <span
                  className="material-symbols-outlined text-3xl text-primary-container"
                  style={card.iconFilled ? { fontVariationSettings: '"FILL" 1' } : {}}
                >
                  {card.icon}
                </span>
              </div>
              <h3 className="font-headline-lg text-xl text-primary mb-2">{card.title}</h3>
              <p className="font-data-label text-data-label text-on-surface-variant mb-4 uppercase">
                {card.subtitle}
              </p>
              <div className="space-y-2 w-full text-left mt-auto">
                {card.features.map((feature, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-on-secondary-container">
                    <span className="material-symbols-outlined text-sm">check_circle</span>
                    <span className="text-xs font-data-label">{feature}</span>
                  </div>
                ))}
              </div>
            </button>
          ))}
        </section>
      </main>

      {/* Footer */}
      <footer className="flex flex-col md:flex-row justify-between items-center px-6 md:px-margin-desktop py-8 gap-gutter bg-surface-container-lowest border-t border-surface-variant/20">
        <div className="flex flex-col gap-1">
          <div className="font-headline-lg text-xl font-semibold text-primary">MediFlow OS</div>
          <p className="text-on-surface-variant text-sm">Demonstration project. Fictional data only.</p>
        </div>
      </footer>
    </div>
  );
};

export default Home;
