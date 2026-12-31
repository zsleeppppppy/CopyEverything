import type { ClipItem, Notify, CanvasBoard, BoardState } from "./clip";
export interface CardProps {
  item: ClipItem;
  notify: Notify;
  onEdit: (item: ClipItem, fileIndex?: number) => void;
  onCompare: (item: ClipItem) => void;
  compact?: boolean;
}
export interface CanvasProps {
  notify: Notify;
  onEdit: (item: ClipItem, fileIndex?: number) => void;
  onCompare: (item: ClipItem, second?: ClipItem) => void;
  revision: number;
}
export interface ToolBridge {
  copyText(text: string): Promise<void>;
  copyImage(dataUrl: string): Promise<void>;
  saveImage(dataUrl: string): Promise<ClipItem>;
  imageUrl(
    item: ClipItem,
    thumb?: boolean,
    fileIndex?: number,
  ): Promise<string>;
  download(name: string, dataUrl: string): Promise<void>;
  saveBoard(board: CanvasBoard, state: BoardState): Promise<void>;
  deleteBoard(boardId: string): Promise<void>;
  getClip(id: string): Promise<ClipItem | null>;
}
