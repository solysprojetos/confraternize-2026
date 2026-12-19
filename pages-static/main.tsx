import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AdminPage } from "@/components/AdminPage";
import { EspelhoSorteioPage } from "@/components/admin/EspelhoSorteio";
import { RecepcaoPage } from "@/components/RecepcaoPage";
import { SGroupPage } from "@/components/SGroupPage";
import "@/styles.css";

// Roteamento por hash para funcionar em hospedagem estática:
// inscrição da SGroup em "/", área restrita em "#/admin", recepção em "#/recepcao",
// espelho do sorteio (janela do telão) em "#/telao"
function App() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  if (hash.startsWith("#/admin")) return <AdminPage />;
  if (hash.startsWith("#/telao")) return <EspelhoSorteioPage />;
  if (hash.startsWith("#/recepcao")) return <RecepcaoPage />;
  if (hash.startsWith("#/solys")) return <SGroupPage key="solys" empresa="solys" />;
  // O site abre direto na inscrição da SGroup, sem vídeo. A página antiga do
  // convite (InscricaoPage, com os vídeos) ficou fora do ar.
  return <SGroupPage />;
}

createRoot(document.getElementById("root")!).render(<App />);
