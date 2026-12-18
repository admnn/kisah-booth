import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const storage = getStorage(app);

export interface EventData {
  id: string;
  slug: string;
  couple_name: string;
  event_date: string;
  venue: string;
  is_active: boolean;
  is_featured?: boolean;
  bg_photo_url?: string | null;
  bg_tone?: "light" | "dark";
  retention_hours?: number | null;
  expires_at?: number | null;
  event_package?: "booth_live" | "monitoring_live" | "full";
  welcome_title?: string;
  welcome_subtitle?: string;
  welcome_mode?: "booth" | "moment";
  ui_theme?: "editorial" | "y2k";
}

export interface SlotBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FrameTemplate {
  id: string;
  event_id: string;
  name: string;
  shots: number;
  canvas_width?: number;
  canvas_height?: number;
  layer_mode?: "overlay" | "background";
  fill_mode?: "unique" | "mirror";
  overlay_url: string | null;
  slots: SlotBox[];
}

export interface MemoryItem {
  id: string;
  event_id: string;
  guest_name: string;
  guest_token?: string;
  wish_note?: string;
  photo_url: string;
  original_photo_url?: string;
  audio_url: string | null;
  memory_type?: "frame" | "moment";
  is_visible: boolean;
  created_at: number;
}

export interface StudioSession {
  id: string;
  session_code: string;
  event_id: string;
  slug: string;
  frame_id: string;
  frame_name: string;
  fill_mode: "unique" | "mirror";
  framed_url: string;
  preview_url: string;
  raw_urls: string[];
  output_mode: "print_and_softcopy" | "softcopy_only";
  print_copies: number;
  print_status: "pending" | "printed" | "skipped" | "failed";
  created_at: number;
}
