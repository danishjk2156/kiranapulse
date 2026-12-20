import type { Metadata } from "next";
import { InteractiveDemo } from "@/components/InteractiveDemo";

export const metadata: Metadata = {
  title: "Guided Demo — KiranaPulse: The Kirana Mesh",
  description:
    "Interactive 6-chapter walkthrough covering Zero-Typing AI Restock, Snap-to-Cart Parchi, Blind Customer Privacy, 80/20 Margin Math, ACID Khata, and Sunday Settlement.",
};

export default function DemoPage() {
  return <InteractiveDemo />;
}
