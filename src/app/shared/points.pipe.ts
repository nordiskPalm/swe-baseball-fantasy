import { Pipe, PipeTransform } from '@angular/core';

/** Points with a real minus sign (−, not a hyphen). Add `.negative` to colour them too. */
@Pipe({ name: 'points' })
export class PointsPipe implements PipeTransform {
  transform(value: number): string {
    return String(value).replace('-', '\u2212');
  }
}
