import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { ParkingRecord } from '@/lib/types';

const dataFilePath = path.join(process.cwd(), 'data', 'parkings.json');

function readData(): ParkingRecord[] {
  try {
    if (!fs.existsSync(dataFilePath)) {
      fs.writeFileSync(dataFilePath, JSON.stringify([]));
      return [];
    }
    const raw = fs.readFileSync(dataFilePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function writeData(data: ParkingRecord[]) {
  try {
    fs.writeFileSync(dataFilePath, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('Failed to write parkings data:', err);
  }
}

export async function GET() {
  const records = readData();
  return NextResponse.json(records);
}

export async function POST(req: Request) {
  try {
    const newRecord: ParkingRecord = await req.json();
    const current = readData();
    // Prepend new record
    const updated = [newRecord, ...current.filter(r => r.id !== newRecord.id)];
    writeData(updated);
    return NextResponse.json(newRecord, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: 'Failed to save parking record' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const { id, status, exit_time, exit_officer } = await req.json();
    const current = readData();
    const index = current.findIndex(r => r.id === id);
    if (index === -1) {
      return NextResponse.json({ error: 'Record not found' }, { status: 404 });
    }
    current[index] = {
      ...current[index],
      status: status || 'EXITED',
      exit_time: exit_time || Date.now(),
      exit_officer: exit_officer || 'Gate Keluar',
    };
    writeData(current);
    return NextResponse.json(current[index]);
  } catch (err) {
    return NextResponse.json({ error: 'Failed to update record' }, { status: 500 });
  }
}
