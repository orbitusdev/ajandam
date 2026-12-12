import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Ajandam — Takvim",
    short_name: "Ajandam",
    description: "Ekibinin çalışma saatlerini planla ve yönet.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f8fb",
    theme_color: "#5664d8",
    icons: [
      {
        src: "/icons/ajandam-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/ajandam-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/ajandam-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
