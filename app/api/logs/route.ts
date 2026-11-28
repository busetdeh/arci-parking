import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { ActivityLog } from '@/lib/types';

const logsFilePath = path.join(process.cwd(), 'data', 'logs.json');

function readLogs(): ActivityLog[] {
  try {
    if (!fs.existsSync(logsFilePath)) {
      fs.writeFileSync(logsFilePath, JSON.stringify([]));
      return [];
    }
    const raw = fs.readFileSync(logsFilePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function writeLogs(data: ActivityLog[]) {
  try {
    fs.writeFileSync(logsFilePath, JSON.stringify(data.slice(0, 500), null, 2));
  } catch (err) {
    console.error('Failed to write logs data:', err);
  }
}

export async function GET() {
  const logs = readLogs();
  return NextResponse.json(logs);
}

export async function POST(req: Request) {
  try {
    const newLog: ActivityLog = await req.json();
    const current = readLogs();
    const updated = [newLog, ...current];
    writeLogs(updated);
    return NextResponse.json(newLog, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: 'Failed to save log' }, { status: 500 });
  }
}
