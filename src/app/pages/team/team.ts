import { Component } from '@angular/core';
import { TranslatePipe } from '../../i18n/strings';

@Component({
  selector: 'app-team',
  imports: [TranslatePipe],
  template: `
    <h1>{{ 'team.title' | t }}</h1>
    <p class="muted">{{ 'team.placeholder' | t }}</p>
  `,
})
export class Team {}
