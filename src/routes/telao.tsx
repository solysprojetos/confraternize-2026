import { createFileRoute } from "@tanstack/react-router";
import { EspelhoSorteioPage } from "@/components/admin/EspelhoSorteio";

export const Route = createFileRoute("/telao")({
  head: () => ({
    meta: [{ title: "Sorteio — Confraternização 2026" }, { name: "robots", content: "noindex" }],
  }),
  component: EspelhoSorteioPage,
});
