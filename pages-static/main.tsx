import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { InscricaoPage } from "@/components/InscricaoPage";
import { AdminPage } from "@/components/AdminPage";
import { RecepcaoPage } from "@/components/RecepcaoPage";
import { SGroupPage } from "@/components/SGroupPage";
import "@/styles.css";

// Roteamento por hash para funcionar em hospedagem estática:
// site normal em "/", área restrita em "#/admin", recepção em "#/recepcao",
// inscrição só da SGroup (sem vídeo) em "#/sgroup"
function App() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  if (hash.startsWith("#/admin")) return <AdminPage />;
  if (hash.startsWith("#/recepcao")) return <RecepcaoPage />;
  if (hash.startsWith("#/sgroup")) return <SGroupPage />;
  return <InscricaoPage />;
}

createRoot(document.getElementById("root")!).render(<App />);
