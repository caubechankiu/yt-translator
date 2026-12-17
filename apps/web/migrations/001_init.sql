create table yt_translator.videos (
  video_id      text primary key,
  title         text not null,
  channel       text,
  source_kind   text not null check (source_kind in ('manual','asr')),
  source_hash   text not null,
  total_chunks  int  not null check (total_chunks > 0),
  status        text not null check (status in ('translating','partial','done')),
  last_error    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table yt_translator.chunks (
  video_id      text not null references yt_translator.videos on delete cascade,
  chunk_index   int  not null check (chunk_index >= 0),
  src_from      int  not null,
  src_to        int  not null,
  source_lines  jsonb not null,
  cues          jsonb not null,
  translated_at timestamptz not null default now(),
  primary key (video_id, chunk_index)
);

create index videos_updated_at_idx on yt_translator.videos (updated_at desc);
