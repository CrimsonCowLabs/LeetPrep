import { NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs/promises';
import type { Question } from '@/lib/data';

/** A question as stored in leetcode_data.json, keyed by its id. */
type StoredQuestion = Omit<Question, 'id' | 'topics'>;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const company = searchParams.get('company');
  const search = searchParams.get('q');

  const jsonFilePath = path.join(process.cwd(), 'public', 'leetcode_data.json');
  const fileContents = await fs.readFile(jsonFilePath, 'utf8');
  const data = JSON.parse(fileContents);

  let questions = Object.entries(data.questions as Record<string, StoredQuestion>).map(([id, questionData]) => ({
    id,
    ...questionData
  }));

  if (company) {
    questions = questions.filter((question) => 
      question.companies.hasOwnProperty(company)
    );
  }

  if (search) {
    questions = questions.filter((question) => 
      question.title.toLowerCase().includes(search.toLowerCase())
    );
  }

  return NextResponse.json({ questions });
}
