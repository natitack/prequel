/** The glyph a file is drawn with where there is no picture of it: by its name, then its kind. */

import {
  Box,
  Braces,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode,
  FileSpreadsheet,
  FileTerminal,
  FileText,
  FileVideo,
  ImageIcon,
  Shapes,
  type LucideIcon,
} from 'lucide-react';
import { fileExtension, fileKind, type FileKind } from './model';

const KIND_ICON: Readonly<Record<FileKind, LucideIcon>> = {
  picture: ImageIcon,
  vector: Shapes,
  document: FileText,
  data: Braces,
  text: FileText,
  model: Box,
  other: FileIcon,
};

const NAMED: readonly (readonly [LucideIcon, readonly string[]])[] = [
  [
    FileCode,
    ['js', 'jsx', 'ts', 'tsx', 'py', 'go', 'rs', 'rb', 'java', 'c', 'h', 'cpp', 'css', 'html'],
  ],
  [FileTerminal, ['sh', 'bash', 'zsh']],
  [FileSpreadsheet, ['csv', 'tsv', 'xls', 'xlsx', 'parquet']],
  [FileArchive, ['zip', 'tar', 'gz', 'tgz', 'skill']],
  [FileAudio, ['mp3', 'wav', 'ogg', 'm4a', 'flac']],
  [FileVideo, ['mp4', 'mov', 'webm', 'mkv']],
];

const BY_EXTENSION = new Map(
  NAMED.flatMap(([icon, names]) => names.map((name) => [name, icon] as const))
);

export const fileIcon = (path: string): LucideIcon =>
  BY_EXTENSION.get(fileExtension(path)) ?? KIND_ICON[fileKind(path)];
