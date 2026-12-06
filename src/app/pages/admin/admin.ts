import { Component } from '@angular/core';
import { TranslatePipe } from '../../i18n/strings';

@Component({
  selector: 'app-admin',
  imports: [TranslatePipe],
  template: `
    <h1>{{ 'admin.title' | t }}</h1>
    <p class="muted">{{ 'admin.placeholder' | t }}</p>
  `,
})
export class Admin {}
