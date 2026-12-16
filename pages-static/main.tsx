import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { InscricaoPage } from "@/components/InscricaoPage";
import { AdminPage } from "@/components/AdminPage";
import { RecepcaoPage } from "@/components/RecepcaoPage";
import "@/styles.css";

// Roteamento por hash para funcionar em hospedagem estática:
// site normal em "/", área restrita em "#/admin", recepção em "#/recepcao"
function App() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  if (hash.startsWith("#/admin")) return <AdminPage />;
  if (hash.startsWith("#/recepcao")) return <RecepcaoPage />;
  return <InscricaoPage />;
}

createRoot(document.getElementById("root")!).render(<App />);
