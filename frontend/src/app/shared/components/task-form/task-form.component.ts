import { Component, effect, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Task } from '../../../core/models/models';
import { SpeechService } from '../../../core/services/speech.service';

/** Used for both Add and Edit: pass [task] to edit. */
@Component({
  selector: 'app-task-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <form class="card" [formGroup]="form" (ngSubmit)="submit()">

      <h2 style="margin-bottom:14px">
        {{ task() ? 'Edit task' : 'Add task' }}
      </h2>

      <div class="field">
        <label for="t">Title</label>

        <input
          id="t"
          formControlName="title"
          placeholder="e.g. Book dentist appointment"
          (input)="onTitleManuallyEdited()"
        >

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
          formControlName="description">
        </textarea>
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
            (click)="cancelForm()">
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

  // Prevent voice results from overwriting manually typed text.
  titleEditedManually = false;

  form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(80)]],
    description: [''],
    dueDate: ['']
  });

  constructor() {

    // Reset the form when opening Add or Edit.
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

    // Put recognized speech into the title field.
    effect(() => {
      const text = this.speech.finalTranscript();

      if (text && !this.titleEditedManually) {
        this.setTitleFromVoice(text);
      }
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

  // Detect when the user manually edits the title.
  onTitleManuallyEdited(): void {
    this.titleEditedManually = true;
  }

  // Set voice transcript in the title field.
  setTitleFromVoice(text: string): void {
    const clean = text.trim().slice(0, 80);

    if (!clean) return;

    this.form.controls.title.setValue(clean);
    this.form.controls.title.markAsDirty();
    this.form.controls.title.markAsTouched();
  }

  // Cancel the form and clear voice data.
  cancelForm(): void {
    this.titleEditedManually = true;
    this.speech.stopAndClearTranscript();
    this.cancel.emit();
  }

  // Save task.
  submit(): void {

    if (this.form.invalid) return;

    const value = this.form.getRawValue();

    // Prevent any late speech result from changing the form.
    this.titleEditedManually = true;
    this.speech.stopAndClearTranscript();

    this.save.emit({
      title: value.title,
      description: value.description,
      dueDate: value.dueDate || null
    });

    // Reset only after adding a new task.
    if (!this.task()) {
      this.form.reset({
        title: '',
        description: '',
        dueDate: ''
      });
    }
  }
}