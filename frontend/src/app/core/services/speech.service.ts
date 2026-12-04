import { Injectable, signal } from '@angular/core';

interface SpeechRecognitionAlternative {
  transcript: string;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionEvent {
  resultIndex: number;
  results: SpeechRecognitionResult[];
}

interface SpeechRecognitionErrorEvent {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognitionInstance;
}

interface SpeechWindow extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

@Injectable({ providedIn: 'root' })
export class SpeechService {
  finalTranscript = signal('');
  isListening = signal(false);
  error = signal<string | null>(null);

  private recognition: SpeechRecognitionInstance | null = null;
  private clearWhenStopped = false;

  startListening(): void {
    const speechWindow = window as SpeechWindow;

    const Recognition =
      speechWindow.SpeechRecognition ||
      speechWindow.webkitSpeechRecognition;

    if (!Recognition) {
      this.error.set('unsupported-browser');
      this.isListening.set(false);
      return;
    }

    if (this.isListening()) return;

    this.error.set(null);
    this.finalTranscript.set('');
    this.clearWhenStopped = false;

    this.recognition = new Recognition();

    this.recognition.lang = 'en-IN';
    this.recognition.continuous = true;
    this.recognition.interimResults = true;

    this.recognition.onstart = () => {
      this.isListening.set(true);
    };

    this.recognition.onresult = (event: SpeechRecognitionEvent) => {
      let newTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];

        if (result.isFinal) {
          newTranscript += result[0].transcript;
        }
      }

      if (newTranscript.trim()) {
        this.finalTranscript.set(
          `${this.finalTranscript()} ${newTranscript}`.trim()
        );
      }
    };

    this.recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      const errorMap: Record<string, string> = {
        'not-allowed': 'permission-denied',
        'service-not-allowed': 'permission-denied',
        'no-speech': 'no-speech',
        'audio-capture': 'microphone-unavailable',
        'network': 'network',
        'aborted': 'recognition-aborted'
      };

      this.error.set(errorMap[event.error] || 'recognition-error');
      this.isListening.set(false);
    };

    this.recognition.onend = () => {
      this.isListening.set(false);

      if (this.clearWhenStopped) {
        this.clearWhenStopped = false;
        this.clearTranscript();
      }
    };

    try {
      this.recognition.start();
    } catch {
      this.error.set('recognition-error');
      this.isListening.set(false);
    }
  }

  stopListening(): void {
    if (this.recognition && this.isListening()) {
      this.recognition.stop();
    }
  }

  stopAndClearTranscript(): void {
    if (this.recognition && this.isListening()) {
      this.clearWhenStopped = true;
      this.recognition.stop();
    } else {
      this.clearWhenStopped = false;
      this.clearTranscript();
    }
  }

  clearTranscript(): void {
    if (this.recognition) {
      const recognition = this.recognition;
      this.recognition = null;

      recognition.onstart = null;
      recognition.onend = null;
      recognition.onerror = null;
      recognition.onresult = null;

      if (this.isListening()) {
        recognition.abort();
      }
    }

    this.isListening.set(false);
    this.finalTranscript.set('');
    this.error.set(null);
  }
}