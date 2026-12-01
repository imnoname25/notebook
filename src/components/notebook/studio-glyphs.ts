import { Code, Terminal, Database, Server, Network, Briefcase, Calendar, Layers, Rocket, FileText, Folder, Wallet, ChartNoAxesColumn, Shield, KeyRound, Heart, Star, House, Wrench, Plane, Map, Car, TrainFront, Camera, Image, Gamepad2, Dices, BookOpen, GraduationCap, Lightbulb, Coffee } from "lucide-react";
import type { STUDIO_ICONS } from "@/lib/visual-appearance";

export const studioGlyphs = {
  code: Code, terminal: Terminal, database: Database, server: Server, network: Network,
  briefcase: Briefcase, calendar: Calendar, layers: Layers, rocket: Rocket, file: FileText,
  folder: Folder, wallet: Wallet, chart: ChartNoAxesColumn, shield: Shield, key: KeyRound,
  heart: Heart, star: Star, house: House, wrench: Wrench, plane: Plane, map: Map,
  car: Car, train: TrainFront, camera: Camera, image: Image, gamepad: Gamepad2,
  dice: Dices, book: BookOpen, graduation: GraduationCap, lightbulb: Lightbulb, coffee: Coffee,
} satisfies Record<keyof typeof STUDIO_ICONS, typeof Code>;
