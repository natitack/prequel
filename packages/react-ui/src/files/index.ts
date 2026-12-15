/**
 * `@workers/react-ui/files`: a file manager over one flat listing. Its own entry, so a product with
 * no files carries none of it. Paths and bytes only: what a file is to a product arrives as props.
 */

export { FileBrowser, type FileBrowserProps } from './FileBrowser';
export { FileGallery, type FileGalleryProps } from './FileGallery';
export {
  FileTree,
  fileTreeRowVariants,
  type FileTreeEdit,
  type FileTreeProps,
  type FileTreeTarget,
  type SourceResult,
} from './FileTree';
export { fileIcon } from './fileIcons';
export { FileStackCard, type FileStackCardProps } from './FileStackCard';
export {
  CompactFileList,
  FileGrid,
  FileRecents,
  FileRows,
  FileToolbar,
  FolderPills,
  fileGridVariants,
  type CompactFileListProps,
  type FileListProps,
  type FileRecentsProps,
  type FileToolbarProps,
  type FolderPillsProps,
} from './FileLists';
export {
  FileRow,
  FileTile,
  fileRowVariants,
  fileTileVariants,
  type FilePartsProps,
  type FileRowLook,
} from './FileParts';
export {
  FILE_CHUNK,
  useFileBrowserState,
  useFileSelection,
  useFileTreeState,
  useNearScreen,
  useShownFiles,
  useVectorPicture,
  type FileBrowserState,
  type FileSelection,
  type FileTreeState,
  type FileView,
  type ShownFiles,
} from './hooks';
export {
  useFileLayer,
  type FileHistory,
  type FileLayer,
  type FileLayerOptions,
} from './useFileLayer';
export {
  fileExtension,
  fileKind,
  fileName,
  folderOf,
  formatFileAge,
  formatFileDate,
  formatFileSize,
  foldersAbove,
  indexFiles,
  recentFiles,
  searchFiles,
  sortFiles,
  treeRows,
  type FileIndex,
  type FileItem,
  type FileKind,
  type FileSort,
  type FolderEntry,
  type TreeOrder,
  type TreeRow,
} from './model';
