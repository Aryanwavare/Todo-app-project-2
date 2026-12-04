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

@Injectable({
  providedIn: 'root'
})
export class SpeechService {

  // Stores the recognized final speech.
  finalTranscript = signal('');

  // Indicates whether speech recognition is active.
  isListening = signal(false);

  // Stores any speech recognition error.
  error = signal<string | null>(null);

  private recognition: SpeechRecognitionInstance | null = null;

  // Clears the transcript after speech recognition stops.
  private clearWhenStopped = false;

  startListening(): void {

    const speechWindow = window as SpeechWindow;

    const Recognition =
      speechWindow.SpeechRecognition ||
      speechWindow.webkitSpeechRecognition;

    // Check browser support.
    if (!Recognition) {
      this.error.set('unsupported-browser');
      return;
    }

    // Prevent starting recognition twice.
    if (this.isListening()) {
      return;
    }

    this.error.set(null);
    this.finalTranscript.set('');
    this.clearWhenStopped = false;

    this.recognition = new Recognition();

    this.recognition.lang = 'en-IN';
    this.recognition.continuous = true;
    this.recognition.interimResults = true;

    // Recognition started.
    this.recognition.onstart = () => {
      this.isListening.set(true);
    };

    // Receive speech results.
    this.recognition.onresult = (event: SpeechRecognitionEvent) => {

      let newTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {

        const result = event.results[i];

        if (result.isFinal) {
          newTranscript += result[0].transcript;
        }
      }

      if (newTranscript.trim()) {

        const existing = this.finalTranscript();

        this.finalTranscript.set(
          `${existing} ${newTranscript}`.trim()
        );
      }
    };

    // Handle recognition errors.
    this.recognition.onerror = (event: SpeechRecognitionErrorEvent) => {

      const errorMap: Record<string, string> = {
        'not-allowed': 'permission-denied',
        'service-not-allowed': 'permission-denied',
        'no-speech': 'no-speech',
        'audio-capture': 'microphone-unavailable',
        'network': 'network',
        'aborted': 'recognition-aborted'
      };

      this.error.set(
        errorMap[event.error] || 'recognition-error'
      );

      this.isListening.set(false);
    };

    // Recognition stopped.
    this.recognition.onend = () => {

      this.isListening.set(false);

      if (this.clearWhenStopped) {
        this.clearWhenStopped = false;
        this.clearTranscript();
      }
    };

    // Start recognition.
    try {
      this.recognition.start();
    } catch {
      this.error.set('recognition-error');
      this.isListening.set(false);
    }
  }

  // Stop listening but keep the recognized transcript.
  stopListening(): void {

    if (this.recognition && this.isListening()) {

      try {
        this.recognition.stop();
      } catch {
        this.isListening.set(false);
      }
    }
  }

  // Stop listening and clear the transcript after recognition ends.
  stopAndClearTranscript(): void {

    if (this.recognition && this.isListening()) {

      this.clearWhenStopped = true;

      try {
        this.recognition.stop();
      } catch {
        this.clearWhenStopped = false;
        this.isListening.set(false);
        this.clearTranscript();
      }

    } else {

      this.clearWhenStopped = false;
      this.clearTranscript();
    }
  }

  // Clear recognized text and errors.
  clearTranscript(): void {
    this.finalTranscript.set('');
    this.error.set(null);
  }
}