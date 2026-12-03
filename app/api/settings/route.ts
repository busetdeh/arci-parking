import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { ParkingSettings } from '@/lib/types';
import { DEFAULT_SETTINGS, applyScheduledTariff } from '@/lib/storage';

const settingsFilePath = path.join(process.cwd(), 'data', 'settings.json');

function readSettings(): ParkingSettings {
  try {
    if (!fs.existsSync(settingsFilePath)) {
      fs.writeFileSync(settingsFilePath, JSON.stringify(DEFAULT_SETTINGS));
      return DEFAULT_SETTINGS;
    }
    const raw = fs.readFileSync(settingsFilePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function writeSettings(data: ParkingSettings) {
  try {
    fs.writeFileSync(settingsFilePath, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('Failed to write settings data:', err);
  }
}

export async function GET() {
  const current = readSettings();
  const resolved = applyScheduledTariff(current);
  if (resolved.updated_at !== current.updated_at) {
    writeSettings(resolved);
  }
  return NextResponse.json(resolved);
}

export async function POST(req: Request) {
  try {
    const update: Partial<ParkingSettings> = await req.json();
    const current = readSettings();
    const updated: ParkingSettings = {
      ...current,
      ...update,
      updated_at: Date.now(),
    };
    writeSettings(updated);
    return NextResponse.json(updated);
  } catch (err) {
    return NextResponse.json({ error: 'Failed to update settings' }, { status: 500 });
  }
}
