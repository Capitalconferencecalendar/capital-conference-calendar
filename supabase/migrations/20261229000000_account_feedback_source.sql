alter table public.platform_feedback
  drop constraint platform_feedback_section_check,
  add constraint platform_feedback_section_check
  check (section in ('discovery', 'market_intel', 'workspace', 'account'));
