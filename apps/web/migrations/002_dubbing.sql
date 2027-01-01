create table yt_translator.dubbings (
  video_id     text primary key references yt_translator.videos on delete cascade,
  source_hash  text not null,
  total_parts  int  not null check (total_parts > 0),
  voice        text not null,
  status       text not null check (status in ('processing','partial','done')),
  last_error   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table yt_translator.dubbing_parts (
  video_id     text not null references yt_translator.dubbings on delete cascade,
  part_index   int  not null check (part_index >= 0),
  word_from    int  not null,
  word_to      int  not null,
  start_ms     int  not null,
  end_ms       int  not null,
  sentences    jsonb not null,
  script       jsonb,
  script_rev   uuid,
  cues         jsonb,
  audio_path   text,
  audio_bytes  int,
  updated_at   timestamptz not null default now(),
  primary key (video_id, part_index)
);
