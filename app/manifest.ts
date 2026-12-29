import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FG Human Resource",
    short_name: "FG HR",
    start_url: "/kiosk",
    display: "standalone",
    background_color: "#f4f6f5",
    theme_color: "#14532d",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
