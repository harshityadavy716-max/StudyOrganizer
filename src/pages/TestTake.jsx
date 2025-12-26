import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, Clock, CheckCircle, XCircle, AlertCircle } from 'lucide-react'
import { getTest, updateTest, getResources, getResourceBlob, createMistake } from '../services/db'
import { generateTest, evaluateAnswers } from '../services/gemini'
import './TestTake.css'

function TestTake() {
    const { testId } = useParams();
    const navigate = useNavigate();

    const [test, setTest] = useState(null);
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);
    const [questions, setQuestions] = useState([]);
    const [answers, setAnswers] = useState({});
    const [currentIndex, setCurrentIndex] = useState(0);
    const [timeLeft, setTimeLeft] = useState(0);
    const [submitted, setSubmitted] = useState(false);
    const [results, setResults] = useState(null);

    const timerRef = useRef(null);

    useEffect(() => {
        loadTest();
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [testId]);

    async function loadTest() {
        try {
            const testData = await getTest(parseInt(testId));
            setTest(testData);

            if (testData.completedAt) {
                // Test already completed, show results
                setQuestions(testData.questions || []);
                setAnswers(testData.answers || {});
                setSubmitted(true);
                setResults({
                    score: testData.score,
                    evaluations: testData.evaluations || []
                });
            } else if (testData.questions?.length > 0) {
                // Resume existing test
                setQuestions(testData.questions);
                setTimeLeft(testData.config?.timeLimit * 60 || 1800);
                startTimer();
            } else {
                // Generate new questions
                await generateQuestions(testData);
            }
        } catch (error) {
            console.error('Failed to load test:', error);
        } finally {
            setLoading(false);
        }
    }

    async function generateQuestions(testData) {
        setGenerating(true);
        try {
            // Get content from resources
            let content = 'General knowledge test.';

            if (testData.scope?.chapterIds?.length > 0) {
                const resources = await getResources(testData.scope.chapterIds[0]);
                const textContent = [];

                for (const resource of resources) {
                    if (resource.type === 'note' && resource.content) {
                        textContent.push(resource.content);
                    }
                }

                if (textContent.length > 0) {
                    content = textContent.join('\n\n');
                }
            }

            const result = await generateTest({
                content,
                questionCount: testData.config?.questionCount || 10,
                difficulty: testData.config?.difficulty || 'medium',
                types: testData.config?.types || ['mcq']
            });

            setQuestions(result.questions || []);
            setTimeLeft(testData.config?.timeLimit * 60 || 1800);

            // Save questions to test
            await updateTest(testData.id, { questions: result.questions });

            startTimer();
        } catch (error) {
            console.error('Failed to generate questions:', error);
            alert('Failed to generate questions. Please check your Gemini API key in Settings.');
        } finally {
            setGenerating(false);
        }
    }

    function startTimer() {
        timerRef.current = setInterval(() => {
            setTimeLeft(prev => {
                if (prev <= 1) {
                    clearInterval(timerRef.current);
                    handleSubmit();
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
    }

    async function handleSubmit() {
        if (timerRef.current) clearInterval(timerRef.current);

        setSubmitted(true);

        try {
            // Simple scoring for MCQs
            let correct = 0;
            const evaluations = questions.map((q, i) => {
                const userAnswer = answers[i] || '';
                const isCorrect = q.type === 'mcq'
                    ? userAnswer.toUpperCase() === q.correctAnswer?.toUpperCase()
                    : false; // Subjective needs AI evaluation

                if (isCorrect) correct++;

                return {
                    questionId: q.id,
                    isCorrect,
                    userAnswer,
                    correctAnswer: q.correctAnswer
                };
            });

            const score = Math.round((correct / questions.length) * 100);

            setResults({ score, evaluations });

            // Save results
            await updateTest(test.id, {
                completedAt: new Date(),
                score,
                answers,
                evaluations
            });

            // Add mistakes to mistake book
            for (let i = 0; i < evaluations.length; i++) {
                if (!evaluations[i].isCorrect && answers[i]) {
                    await createMistake({
                        testId: test.id,
                        questionText: questions[i].question,
                        correctAnswer: questions[i].correctAnswer,
                        userAnswer: answers[i],
                        category: 'conceptual'
                    });
                }
            }
        } catch (error) {
            console.error('Failed to submit test:', error);
        }
    }

    const formatTime = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    if (loading || generating) {
        return (
            <div className="test-take-page">
                <div className="page-header">
                    <Link to="/tests" className="page-header-back">
                        <ArrowLeft size={20} />
                    </Link>
                    <div className="page-header-content">
                        <h1 className="page-header-title">Loading Test...</h1>
                    </div>
                </div>
                <div className="test-loading">
                    <div className="loading-spinner" />
                    <p>{generating ? 'Generating questions with AI...' : 'Loading test...'}</p>
                </div>
            </div>
        );
    }

    // Results view
    if (submitted && results) {
        return (
            <div className="test-take-page">
                <div className="page-header">
                    <Link to="/tests" className="page-header-back">
                        <ArrowLeft size={20} />
                    </Link>
                    <div className="page-header-content">
                        <h1 className="page-header-title">Test Results</h1>
                    </div>
                </div>

                <div className="page-content">
                    <div className="results-card card">
                        <div className="results-score">
                            <div className={`score-circle ${results.score >= 70 ? 'good' : results.score >= 50 ? 'okay' : 'poor'}`}>
                                {results.score}%
                            </div>
                            <h2>{test?.title}</h2>
                            <p>
                                {results.evaluations.filter(e => e.isCorrect).length} / {questions.length} correct
                            </p>
                        </div>
                    </div>

                    <div className="results-breakdown">
                        {questions.map((q, i) => (
                            <div key={i} className={`question-result card ${results.evaluations[i]?.isCorrect ? 'correct' : 'incorrect'}`}>
                                <div className="result-icon">
                                    {results.evaluations[i]?.isCorrect ? (
                                        <CheckCircle size={20} />
                                    ) : (
                                        <XCircle size={20} />
                                    )}
                                </div>
                                <div className="result-content">
                                    <p className="result-question">{q.question}</p>
                                    <p className="result-answer">
                                        Your answer: {answers[i] || '(not answered)'}
                                    </p>
                                    {!results.evaluations[i]?.isCorrect && (
                                        <p className="result-correct">
                                            Correct: {q.correctAnswer}
                                        </p>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        );
    }

    // Test view
    const currentQuestion = questions[currentIndex];

    return (
        <div className="test-take-page">
            <div className="page-header">
                <Link to="/tests" className="page-header-back" onClick={() => {
                    if (timerRef.current) clearInterval(timerRef.current);
                }}>
                    <ArrowLeft size={20} />
                </Link>
                <div className="page-header-content">
                    <h1 className="page-header-title">{test?.title}</h1>
                    <p className="page-header-subtitle">
                        Question {currentIndex + 1} of {questions.length}
                    </p>
                </div>
                <div className="test-timer">
                    <Clock size={16} />
                    <span className={timeLeft < 60 ? 'urgent' : ''}>{formatTime(timeLeft)}</span>
                </div>
            </div>

            <div className="page-content">
                {/* Progress dots */}
                <div className="question-progress">
                    {questions.map((_, i) => (
                        <button
                            key={i}
                            className={`progress-dot ${i === currentIndex ? 'current' : ''} ${answers[i] ? 'answered' : ''}`}
                            onClick={() => setCurrentIndex(i)}
                        >
                            {i + 1}
                        </button>
                    ))}
                </div>

                {/* Question */}
                {currentQuestion && (
                    <div className="question-card card">
                        <div className="question-type badge">
                            {currentQuestion.type?.toUpperCase()}
                        </div>
                        <h2 className="question-text">{currentQuestion.question}</h2>

                        {currentQuestion.type === 'mcq' && currentQuestion.options && (
                            <div className="options-list">
                                {currentQuestion.options.map((option, i) => (
                                    <button
                                        key={i}
                                        className={`option-btn ${answers[currentIndex] === option.charAt(0) ? 'selected' : ''}`}
                                        onClick={() => setAnswers({ ...answers, [currentIndex]: option.charAt(0) })}
                                    >
                                        {option}
                                    </button>
                                ))}
                            </div>
                        )}

                        {(currentQuestion.type === 'subjective' || currentQuestion.type === 'numerical') && (
                            <textarea
                                className="answer-input"
                                placeholder="Type your answer here..."
                                value={answers[currentIndex] || ''}
                                onChange={e => setAnswers({ ...answers, [currentIndex]: e.target.value })}
                            />
                        )}
                    </div>
                )}

                {/* Navigation */}
                <div className="question-nav">
                    <button
                        className="btn btn-secondary"
                        onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))}
                        disabled={currentIndex === 0}
                    >
                        Previous
                    </button>

                    {currentIndex === questions.length - 1 ? (
                        <button
                            className="btn btn-primary"
                            onClick={handleSubmit}
                        >
                            Submit Test
                        </button>
                    ) : (
                        <button
                            className="btn btn-primary"
                            onClick={() => setCurrentIndex(Math.min(questions.length - 1, currentIndex + 1))}
                        >
                            Next
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

export default TestTake;
