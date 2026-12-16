import { createFileRoute } from "@tanstack/react-router";
import { RecepcaoPage } from "@/components/RecepcaoPage";

export const Route = createFileRoute("/recepcao")({
  head: () => ({
    meta: [
      { title: "Recepção — Confraternização 2026" },
      {
        name: "description",
        content: "Área restrita da recepção da Confraternização 2026.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RecepcaoPage,
});
