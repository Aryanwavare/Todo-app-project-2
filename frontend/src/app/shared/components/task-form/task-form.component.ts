import { Component, effect, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Task } from '../../../core/models/models';
import { SpeechService } from '../../../core/services/speech.service';

/** Used for both Add and Edit: pass [task] to edit. */
@Component({
  selector: 'app-task-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  styles: [`
    .title-input-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .title-input-row input {
      flex: 1;
      min-width: 0;
    }

    .mic-button {
      display: grid;
      place-items: center;
      flex: 0 0 44px;
      width: 44px;
      height: 44px;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: #fff;
      color: var(--muted);
      cursor: pointer;
    }

    .mic-button:hover {
      background: #E7F0EC;
      color: var(--pine);
    }

    .mic-button:focus-visible {
      outline: 3px solid #8FCBB8;
      outline-offset: 1px;
    }

    .mic-button.is-listening {
      border-color: var(--brick);
      background: #F9E3DE;
      color: var(--brick);
    }

    .listening-status,
    .voice-error {
      color: var(--brick);
      font-size: .85rem;
    }
  `],
  template: `
    <form class="card" [formGroup]="form" (ngSubmit)="submit()">

      <h2 style="margin-bottom:14px">
        {{ task() ? 'Edit task' : 'Add task' }}
      </h2>

      <div class="field">
        <label for="t">Title</label>

        <div class="title-input-row">
          <input
            id="t"
            formControlName="title"
            placeholder="e.g. Book dentist appointment"
            (input)="onTitleManuallyEdited()"
          >

          <button
            type="button"
            class="mic-button"
            [class.is-listening]="listening()"
            aria-label="Voice input"
            [attr.aria-pressed]="listening()"
            (click)="toggleListening()"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              width="21"
              height="21"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="9" y="2" width="6" height="12" rx="3"></rect>
              <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"></path>
            </svg>
          </button>
        </div>

        @if (listening()) {
          <span class="listening-status" role="status">
            Listening...
          </span>
        }

        @if (voiceError()) {
          <span class="voice-error" role="alert">
            {{ voiceError() }}
          </span>
        }

        @if (form.controls.title.touched && form.controls.title.invalid) {
          <span class="err">
            Add a title (max 80 characters).
          </span>
        }
      </div>

      <div class="field">
        <label for="d">Details (optional)</label>
        <textarea
          id="d"
          rows="3"
          formControlName="description"
        ></textarea>
      </div>

      <div class="field">
        <label for="dueDate">Due Date</label>
        <input
          id="dueDate"
          type="date"
          formControlName="dueDate"
        >
      </div>

      <div class="row">
        <button class="btn" [disabled]="form.invalid">
          {{ task() ? 'Save changes' : 'Add task' }}
        </button>

        @if (task()) {
          <button
            type="button"
            class="btn ghost"
            (click)="cancelTaskEdit()"
          >
            Cancel
          </button>
        }
      </div>
    </form>
  `
})
export class TaskFormComponent {

  private fb = inject(FormBuilder);

  readonly speech = inject(SpeechService);

  task = input<Task | null>(null);

  save = output<{
    title: string;
    description: string;
    dueDate: string | null;
  }>();

  cancel = output<void>();

  listening = signal(false);
  readonly voiceError = signal('');

  // Prevent voice results from overwriting manual edits.
  private titleEditedManually = false;

  form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(80)]],
    description: [''],
    dueDate: ['']
  });

  constructor() {

    // Reset form when opening Add or Edit.
    effect(() => {
      const t = this.task();

      this.titleEditedManually = false;
      this.speech.stopAndClearTranscript();

      this.form.reset({
        title: t?.title ?? '',
        description: t?.description ?? '',
        dueDate: t?.dueDate ?? ''
      });
    });

    // Update title from recognized speech.
    effect(() => {
      const text = this.speech.finalTranscript();

      if (text && !this.titleEditedManually) {
        this.setTitleFromVoice(text);
      }
    });

    // Update microphone status and display errors.
    effect(() => {
      this.listening.set(this.speech.isListening());

      const error = this.speech.error();

      const messages: Record<string, string> = {
        'unsupported-browser': 'Voice input is not supported by this browser.',
        'permission-denied': 'Microphone permission was denied.',
        'no-speech': 'No speech was detected. Please try again.',
        'microphone-unavailable': 'No microphone is available.',
        'network': 'Voice recognition could not connect to the network.',
        'recognition-aborted': 'Voice recognition was stopped.',
        'recognition-error': 'Could not start voice recognition.'
      };

      this.voiceError.set(
        error ? messages[error] || 'Voice recognition failed.' : ''
      );
    });
  }

  // Start or stop voice recognition.
  toggleListening(): void {
    if (this.speech.isListening()) {
      this.speech.stopListening();
      return;
    }

    this.titleEditedManually = false;
    this.speech.startListening();
  }

  // Detect manual title editing.
  onTitleManuallyEdited(): void {
    this.titleEditedManually = true;
  }

  // Put recognized speech into the title field.
  setTitleFromVoice(text: string): void {
    const clean = text.trim().slice(0, 80);

    if (!clean) return;

    this.form.controls.title.setValue(clean);
    this.form.controls.title.markAsDirty();
    this.form.controls.title.markAsTouched();
  }

  // Cancel and clear voice data.
  cancelTaskEdit(): void {
    this.titleEditedManually = true;
    this.speech.stopAndClearTranscript();
    this.cancel.emit();
  }

  // Save task.
  submit(): void {
    if (this.form.invalid) return;

    const value = this.form.getRawValue();

    this.titleEditedManually = true;
    this.speech.stopAndClearTranscript();

    this.save.emit({
      title: value.title,
      description: value.description,
      dueDate: value.dueDate || null
    });

    if (!this.task()) {
      this.form.reset({
        title: '',
        description: '',
        dueDate: ''
      });
    }
  }
}