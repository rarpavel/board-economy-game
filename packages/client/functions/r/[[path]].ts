/** #99 decision 2: invite links get OG tags for message previews (src/og/og.ts). */
import '../../src/i18n/withEnglish.ts';
import { invitePage, type PagesEnv } from '../../src/og/og.ts';

export const onRequestGet = (context: { request: Request; env: PagesEnv }): Promise<Response> =>
  invitePage(context.request, context.env);
