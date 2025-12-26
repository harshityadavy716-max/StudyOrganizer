/**
 * Gemini API Service
 * For AI-powered test generation, evaluation, and analytics
 */

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// Available Gemini models
export const GEMINI_MODELS = [
  { id: 'gemini-2.5-flash-preview-05-20', name: 'Gemini 2.5 Flash (Latest)', description: 'Newest & fastest' },
  { id: 'gemini-2.5-pro-preview-05-06', name: 'Gemini 2.5 Pro (Latest)', description: 'Most capable' },
  { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash', description: 'Fast & capable' },
  { id: 'gemini-1.5-flash', name: 'Gemini 1.5 Flash', description: 'Fast responses' },
  { id: 'gemini-1.5-flash-8b', name: 'Gemini 1.5 Flash 8B', description: 'Lightweight & fast' },
  { id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro', description: 'Very capable' },
  { id: 'gemini-1.0-pro', name: 'Gemini 1.0 Pro', description: 'Legacy model' }
];

/**
 * Get Gemini API key from settings
 */
async function getApiKey() {
  const { getSetting } = await import('./db.js');
  const apiKey = await getSetting('geminiApiKey');
  if (!apiKey || apiKey.trim() === '') {
    throw new Error('Gemini API key not configured. Please add your API key in Settings.');
  }
  return apiKey.trim();
}

/**
 * Get selected Gemini model from settings
 */
async function getSelectedModel() {
  const { getSetting } = await import('./db.js');
  const model = await getSetting('geminiModel');
  return model || 'gemini-2.0-flash'; // Default to 2.0 Flash
}

/**
 * Call Gemini API
 * @param {string} prompt - The prompt to send
 * @param {string} modelOverride - Optional model override
 * @returns {Promise<string>} - Response text
 */
async function callGemini(prompt, modelOverride = null) {
  const apiKey = await getApiKey();
  const model = modelOverride || await getSelectedModel();

  console.log('[Gemini] Using model:', model);

  try {
    const response = await fetch(
      `${GEMINI_API_BASE}/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [{
            parts: [{ text: prompt }]
          }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 8192,
          }
        })
      }
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errorMessage = errorData.error?.message || `HTTP ${response.status}`;

      // Provide helpful error messages
      if (response.status === 400) {
        throw new Error(`Invalid request: ${errorMessage}. Check your API key and model selection.`);
      } else if (response.status === 401 || response.status === 403) {
        throw new Error('Invalid API key. Please check your Gemini API key in Settings.');
      } else if (response.status === 404) {
        throw new Error(`Model "${model}" not found. Try selecting a different model in Settings.`);
      } else if (response.status === 429) {
        throw new Error('Rate limit exceeded. Please wait a moment and try again.');
      } else if (response.status >= 500) {
        throw new Error('Gemini API server error. Please try again later.');
      } else {
        throw new Error(`API Error: ${errorMessage}`);
      }
    }

    const data = await response.json();

    if (!data.candidates || data.candidates.length === 0) {
      throw new Error('No response from Gemini. The content may have been blocked.');
    }

    return data.candidates[0]?.content?.parts?.[0]?.text || '';
  } catch (error) {
    console.error('[Gemini] API Error:', error);
    throw error;
  }
}

/**
 * Parse JSON from AI response (handles markdown code blocks)
 */
function parseAIJSON(text) {
  // Remove markdown code blocks if present
  let cleanText = text
    .replace(/```json\n?/g, '')
    .replace(/```\n?/g, '')
    .trim();

  try {
    return JSON.parse(cleanText);
  } catch (e) {
    // Try to find JSON in the response
    const jsonMatch = cleanText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    throw new Error('Failed to parse AI response as JSON');
  }
}

/**
 * Generate test questions from content
 * @param {object} config - Test configuration
 * @returns {Promise<object>} - Generated test with questions
 */
export async function generateTest(config) {
  const {
    content,           // Text content from PDFs/notes
    questionCount = 10,
    difficulty = 'medium', // easy, medium, hard
    types = ['mcq'],   // mcq, subjective, numerical, case-based
    subject = '',
    chapter = ''
  } = config;

  const typeDescriptions = {
    mcq: 'Multiple Choice Questions (4 options, one correct)',
    subjective: 'Short/Long Answer Questions',
    numerical: 'Numerical/Calculation Problems',
    'case-based': 'Case Study Based Questions'
  };

  const typesList = types.map(t => typeDescriptions[t] || t).join(', ');

  const prompt = `You are an expert examiner creating a ${difficulty}-level test for students.

SUBJECT: ${subject || 'General'}
CHAPTER/TOPIC: ${chapter || 'Mixed Topics'}
NUMBER OF QUESTIONS: ${questionCount}
QUESTION TYPES: ${typesList}

CONTENT TO BASE QUESTIONS ON:
"""
${content.substring(0, 15000)} ${content.length > 15000 ? '...(truncated)' : ''}
"""

INSTRUCTIONS:
1. Create exactly ${questionCount} questions based on the content above
2. Mix question types as specified: ${types.join(', ')}
3. Ensure questions test understanding, not just memorization
4. For MCQs: Provide 4 options (A, B, C, D) with exactly one correct answer
5. Include step-by-step explanations for all answers
6. Difficulty should be ${difficulty}

OUTPUT FORMAT (JSON):
{
  "title": "Test title",
  "questions": [
    {
      "id": 1,
      "type": "mcq",
      "question": "Question text?",
      "options": ["A) Option 1", "B) Option 2", "C) Option 3", "D) Option 4"],
      "correctAnswer": "A",
      "explanation": "Detailed explanation...",
      "difficulty": "${difficulty}",
      "topic": "Specific topic"
    },
    {
      "id": 2,
      "type": "subjective",
      "question": "Question text?",
      "options": null,
      "correctAnswer": "Expected answer key points...",
      "explanation": "Detailed explanation...",
      "difficulty": "${difficulty}",
      "topic": "Specific topic"
    }
  ]
}

Generate the test now:`;

  const response = await callGemini(prompt);
  return parseAIJSON(response);
}

/**
 * Evaluate subjective answers
 * @param {object} config - Evaluation configuration
 * @returns {Promise<object>} - Evaluation results
 */
export async function evaluateAnswers(config) {
  const {
    questions,    // Array of questions
    userAnswers   // Array of user's answers
  } = config;

  const questionsForEval = questions.map((q, i) => ({
    id: q.id,
    question: q.question,
    correctAnswer: q.correctAnswer,
    userAnswer: userAnswers[i] || '(No answer provided)',
    type: q.type
  }));

  const prompt = `You are an expert examiner evaluating student answers.

QUESTIONS AND ANSWERS TO EVALUATE:
${JSON.stringify(questionsForEval, null, 2)}

EVALUATION CRITERIA:
1. For MCQs: Check if answer matches exactly (award full marks or zero)
2. For Subjective: Evaluate conceptual understanding, not exact wording
3. Award partial marks for partially correct answers (0-100%)
4. Identify specific mistakes and misconceptions
5. Categorize mistakes as: conceptual, calculation, memory, or careless

OUTPUT FORMAT (JSON):
{
  "totalScore": 85,
  "maxScore": 100,
  "evaluations": [
    {
      "questionId": 1,
      "score": 100,
      "maxScore": 100,
      "isCorrect": true,
      "feedback": "Correct! Well done.",
      "mistakeCategory": null
    },
    {
      "questionId": 2,
      "score": 50,
      "maxScore": 100,
      "isCorrect": false,
      "feedback": "Partially correct. You missed the key concept of...",
      "mistakeCategory": "conceptual"
    }
  ],
  "summary": {
    "strengths": ["Topic A", "Topic B"],
    "weaknesses": ["Topic C"],
    "recommendations": ["Review concept X", "Practice more Y problems"]
  }
}

Evaluate now:`;

  const response = await callGemini(prompt);
  return parseAIJSON(response);
}

/**
 * Generate study analytics and recommendations
 * @param {object} data - User's study data
 * @returns {Promise<object>} - Analytics and recommendations
 */
export async function generateAnalytics(data) {
  const {
    subjects,
    testScores,
    studyTime,
    mistakes
  } = data;

  const prompt = `You are an AI study coach analyzing a student's learning patterns.

STUDENT DATA:
Subjects: ${JSON.stringify(subjects)}
Test Scores: ${JSON.stringify(testScores)}
Study Time (hours by subject): ${JSON.stringify(studyTime)}
Common Mistakes: ${JSON.stringify(mistakes)}

ANALYSIS REQUIRED:
1. Identify strongest and weakest subjects
2. Find topics needing more attention
3. Detect time vs performance mismatches (studying a lot but not improving)
4. Suggest personalized study strategies
5. Recommend revision priorities

OUTPUT FORMAT (JSON):
{
  "overview": {
    "strongestSubject": "Physics",
    "weakestSubject": "Chemistry",
    "averageScore": 75,
    "studyConsistency": "moderate"
  },
  "subjectAnalysis": [
    {
      "subject": "Physics",
      "strength": 85,
      "weakTopics": ["Thermodynamics"],
      "recommendation": "Focus on numerical practice"
    }
  ],
  "timeMismatch": [
    {
      "subject": "Mathematics",
      "studyHours": 20,
      "averageScore": 60,
      "issue": "High effort, low results",
      "suggestion": "Change study approach from..."
    }
  ],
  "revisionPriority": [
    {"topic": "Organic Chemistry", "urgency": "high", "reason": "Recent test showed gaps"},
    {"topic": "Integration", "urgency": "medium", "reason": "Frequent calculation errors"}
  ],
  "weeklyPlan": {
    "monday": ["Review Organic Chemistry basics - 1hr"],
    "tuesday": ["Practice Integration problems - 1.5hr"],
    "wednesday": ["Physics Thermodynamics theory - 1hr"]
  }
}

Analyze and provide recommendations:`;

  const response = await callGemini(prompt);
  return parseAIJSON(response);
}

/**
 * Generate revision suggestions for mistakes
 * @param {Array} mistakes - Array of mistake entries
 * @returns {Promise<object>} - Revision plan
 */
export async function generateRevisionPlan(mistakes) {
  const prompt = `You are a study coach creating a revision plan for a student.

MISTAKE LOG:
${JSON.stringify(mistakes, null, 2)}

CREATE A REVISION PLAN:
1. Group similar mistakes
2. Identify root causes
3. Suggest specific remediation steps
4. Create a spaced repetition schedule

OUTPUT FORMAT (JSON):
{
  "mistakePatterns": [
    {
      "pattern": "Sign errors in integration",
      "frequency": 5,
      "rootCause": "Rushing through sign changes",
      "fix": "Slow down and track signs separately"
    }
  ],
  "revisionSchedule": [
    {
      "day": 1,
      "focus": "Integration sign rules",
      "activities": ["Review theory", "5 practice problems"]
    },
    {
      "day": 3,
      "focus": "Review integration mistakes",
      "activities": ["Redo original problems", "New similar problems"]
    }
  ],
  "resources": [
    {"topic": "Integration", "type": "video", "suggestion": "Watch derivative/integral relationship video"}
  ]
}

Generate revision plan:`;

  const response = await callGemini(prompt);
  return parseAIJSON(response);
}

/**
 * Extract text content from PDF for AI processing
 * @param {string} pdfText - Extracted PDF text
 * @param {number} maxLength - Maximum characters to return
 * @returns {string} - Cleaned text
 */
export function cleanContentForAI(pdfText, maxLength = 20000) {
  // Remove excessive whitespace
  let cleaned = pdfText
    .replace(/\s+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Truncate if too long
  if (cleaned.length > maxLength) {
    cleaned = cleaned.substring(0, maxLength) + '...';
  }

  return cleaned;
}

// Export sendMessage as alias for callGemini (used by smartReminder.js)
export const sendMessage = async (messages) => {
  // Extract the last user message as the prompt
  const lastMessage = messages.find(m => m.role === 'user');
  if (!lastMessage) throw new Error('No user message provided');
  return callGemini(lastMessage.content);
};

export default {
  generateTest,
  evaluateAnswers,
  generateAnalytics,
  generateRevisionPlan,
  cleanContentForAI,
  sendMessage
};
