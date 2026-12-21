import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Digital Product Studio",
    short_name: "Product Studio",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f8fc",
    theme_color: "#181c33",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
