import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, BaseRouteReuseStrategy } from '@angular/router';

/**
 * Rebuilds the pages under `l/:leagueId` when another league opens. By default the router
 * keeps a page when only a param changes, so it would never load the new league's data and
 * would keep state (forms, drafts, live listeners) from the old one.
 */
@Injectable()
export class LeagueReuseStrategy extends BaseRouteReuseStrategy {
  override shouldReuseRoute(future: ActivatedRouteSnapshot, curr: ActivatedRouteSnapshot): boolean {
    return (
      super.shouldReuseRoute(future, curr) &&
      future.paramMap.get('leagueId') === curr.paramMap.get('leagueId')
    );
  }
}
