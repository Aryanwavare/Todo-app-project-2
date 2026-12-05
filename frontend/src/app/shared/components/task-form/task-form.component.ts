import { Component, effect, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Task } from '../../../core/models/models';
import { SpeechService } from '../../../core/services/speech.service';

/** Used for both Add and Edit: pass [task] to edit. */
@Component({
  selector: 'app-task-form', standalone: true, imports: [ReactiveFormsModule],
  styles: [`
    .title-input-row { display: flex; align-items: center; gap: 8px; }
    .title-input-row input { flex: 1; min-width: 0; }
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
    .mic-button:hover { background: #E7F0EC; color: var(--pine); }
    .mic-button:focus-visible { outline: 3px solid #8FCBB8; outline-offset: 1px; }
    .mic-button.is-listening { border-color: var(--brick); background: #F9E3DE; color: var(--brick); }
    .listening-status { color: var(--brick); font-size: .85rem; }
    .voice-error { color: var(--brick); font-size: .85rem; }
    .voice-help { color: var(--muted); font-size: .8rem; }
  `],
  template: `
  <form class="card" [formGroup]="form" (ngSubmit)="submit()">
    <h2 style="margin-bottom:14px">{{ task() ? 'Edit task' : 'Add task' }}</h2>
    <div class="field"><label for="t">Title</label>
      <div class="title-input-row">
        <input id="t" formControlName="title" placeholder="e.g. Book dentist appointment">
        <button
          type="button"
          class="mic-button"
          [class.is-listening]="listening()"
          aria-label="Voice input"
          [attr.aria-pressed]="listening()"
          (click)="toggleListening()">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="9" y="2" width="6" height="12" rx="3"></rect>
            <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"></path>
          </svg>
        </button>
      </div>
      @if (speech.isListening()) { <span class="listening-status" role="status">Listening...</span> }
      @if (voiceError()) { <span class="voice-error" role="status" aria-live="polite">{{ voiceError() }}</span> }
      <span class="voice-help">Voice input is optional. You can always type your title.</span>
      @if (form.controls.title.touched && form.controls.title.invalid) { <span class="err">Add a title (max 80 characters).</span> }
    </div>
    <div class="field"><label for="d">Details (optional)</label><textarea id="d" rows="3" formControlName="description"></textarea></div>
    <div class="field">
  <label for="dueDate">Due Date</label>
  <input id="dueDate" type="date" formControlName="dueDate">
</div>
    <div class="row">
      <button class="btn" [disabled]="form.invalid">{{ task() ? 'Save changes' : 'Add task' }}</button>
      @if (task()) { <button type="button" class="btn ghost" (click)="cancelTaskEdit()">Cancel</button> }
    </div>
  </form>`
})
export class TaskFormComponent {
  private fb = inject(FormBuilder);
  readonly speech = inject(SpeechService);
  task = input<Task | null>(null);
  saveVersion = input(0);
  save = output<{
  title: string;
  description: string;
  dueDate: string | null;
}>();
  cancel = output<void>();
  listening = signal(false);
  readonly voiceError = signal('');
  form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(80)]],
    description: [''],
    dueDate: ['']
  });
  private titleAtSpeechStart = '';
  private lastAppliedSpeechTitle: string | null = null;
  private lastSaveVersion = 0;

  toggleListening() {
    if (this.speech.isListening()) {
      this.speech.stopListening();
      this.listening.set(false);
      return;
    }

    this.titleAtSpeechStart = this.form.controls.title.value;
    this.lastAppliedSpeechTitle = null;
    this.speech.startListening();
    this.listening.set(this.speech.isListening());
  }

  constructor() {
    effect(() => {
      const t = this.task();
      this.speech.clearTranscript();
      this.titleAtSpeechStart = t?.title ?? '';
      this.lastAppliedSpeechTitle = null;
      this.form.reset({
        title: t?.title ?? '',
        description: t?.description ?? '',
        dueDate: t?.dueDate ?? ''
      });
    });

    effect(() => {
      const version = this.saveVersion();
      if (version > this.lastSaveVersion) {
        this.lastSaveVersion = version;
        this.form.reset({ title: '', description: '', dueDate: '' });
        this.speech.clearTranscript();
      }
    });

    effect(() => {
      const text = this.speech.finalTranscript();
      if (text) {
        const titleControl = this.form.controls.title;
        const expectedTitle = this.lastAppliedSpeechTitle ?? this.titleAtSpeechStart;

        if (titleControl.value === expectedTitle) {
          const voiceTitle = text.trim().slice(0, 80);
          titleControl.setValue(voiceTitle);
          titleControl.markAsDirty();
          this.lastAppliedSpeechTitle = voiceTitle;
        }
      }
    });

    effect(() => {
      this.listening.set(this.speech.isListening());
      const error = this.speech.error();
      const messages: Record<string, string> = {
        'unsupported-browser': 'Voice input is not available in this browser. You can still type your title.',
        'permission-denied': 'Microphone access is blocked. Allow microphone access for this site in your browser settings, or type your title.',
        'no-speech': 'I did not hear anything. Check your microphone and try again, or type your title.',
        'microphone-unavailable': 'No microphone was found. Connect a microphone or type your title.',
        'network': 'Your browser could not reach its speech service. Check your internet connection, or type your title.',
        'recognition-aborted': 'Voice input stopped. Try again, or type your title.',
        'recognition-error': 'Voice input could not start. You can still type your title.'
      };
      this.voiceError.set(error ? messages[error] || 'Voice recognition failed.' : '');
    });
  }

  cancelTaskEdit() {
    this.speech.clearTranscript();
    this.lastAppliedSpeechTitle = null;
    this.cancel.emit();
  }

  submit() {
    if (this.form.invalid) return;

    const value = this.form.getRawValue();
    this.save.emit({
      title: value.title,
      description: value.description,
      dueDate: value.dueDate || null
    });
  }
}