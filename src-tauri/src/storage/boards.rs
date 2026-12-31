use super::{now, Result, Storage, StorageError};
use crate::models::{CanvasBoard, CanvasBoardState, CanvasEdge, CanvasNode};
use rusqlite::params;
use std::collections::HashSet;

impl Storage {
    pub fn list_boards(&self) -> Result<Vec<CanvasBoard>> {
        let mut statement = self.conn.prepare_cached(
            "SELECT id,title,viewport_x,viewport_y,zoom,updated_at
             FROM canvas_boards ORDER BY updated_at DESC,rowid DESC",
        )?;
        let boards = statement.query_map([], |r| {
            Ok(CanvasBoard {
                id: r.get(0)?,
                title: r.get(1)?,
                viewport_x: r.get(2)?,
                viewport_y: r.get(3)?,
                zoom: r.get(4)?,
                updated_at: r.get(5)?,
            })
        })?;
        Ok(boards.collect::<rusqlite::Result<_>>()?)
    }

    pub fn get_board_state(&self, id: &str) -> Result<CanvasBoardState> {
        let nodes:Vec<CanvasNode> = self.conn.prepare_cached(
            "SELECT id,board_id,node_type,clip_id,title,note_content,x,y,width,height,color,z_index
             FROM canvas_nodes WHERE board_id=?1 AND
             (clip_id IS NULL OR EXISTS (
                 SELECT 1 FROM clip_items WHERE id=canvas_nodes.clip_id AND (expires_at IS NULL OR expires_at>?2)
             )) ORDER BY z_index,rowid",
        )?.query_map(params![id,now()], |r| Ok(CanvasNode {
            id:r.get(0)?,board_id:r.get(1)?,node_type:r.get(2)?,clip_id:r.get(3)?,
            title:r.get(4)?,note_content:r.get(5)?,x:r.get(6)?,y:r.get(7)?,width:r.get(8)?,
            height:r.get(9)?,color:r.get(10)?,z_index:r.get(11)?,
        }))?.collect::<rusqlite::Result<_>>()?;
        let ids: HashSet<_> = nodes.iter().map(|n| n.id.as_str()).collect();
        let mut edges:Vec<CanvasEdge> = self.conn.prepare_cached(
            "SELECT id,board_id,source_node_id,target_node_id,label FROM canvas_edges WHERE board_id=?1 ORDER BY rowid",
        )?.query_map([id], |r| Ok(CanvasEdge {
            id:r.get(0)?,board_id:r.get(1)?,source_node_id:r.get(2)?,target_node_id:r.get(3)?,label:r.get(4)?,
        }))?.collect::<rusqlite::Result<_>>()?;
        edges.retain(|e| {
            ids.contains(e.source_node_id.as_str()) && ids.contains(e.target_node_id.as_str())
        });
        Ok(CanvasBoardState { nodes, edges })
    }

    pub fn save_board(&self, board: &CanvasBoard, state: &CanvasBoardState) -> Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            "INSERT INTO canvas_boards(id,title,viewport_x,viewport_y,zoom,updated_at) VALUES(?1,?2,?3,?4,?5,?6)
             ON CONFLICT(id) DO UPDATE SET title=?2,viewport_x=?3,viewport_y=?4,zoom=?5,updated_at=?6",
            params![board.id, board.title,board.viewport_x,board.viewport_y,board.zoom.clamp(0.25,2.5),board.updated_at],
        )?;
        tx.execute("DELETE FROM canvas_edges WHERE board_id=?1", [&board.id])?;
        tx.execute("DELETE FROM canvas_nodes WHERE board_id=?1", [&board.id])?;
        {
            // A delayed autosave must not resurrect references purged while the canvas was open.
            let mut insert_node = tx.prepare_cached(
                "INSERT INTO canvas_nodes(id,board_id,node_type,clip_id,title,note_content,x,y,width,height,color,z_index)
                 SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12
                 WHERE ?4 IS NULL OR EXISTS (
                    SELECT 1 FROM clip_items WHERE id=?4 AND (expires_at IS NULL OR expires_at>?13)
                 )",
            )?;
            let mut ids = HashSet::new();
            let at = now();
            for n in &state.nodes {
                if n.board_id != board.id
                    || (n.node_type == "clip") != n.clip_id.is_some()
                    || !matches!(n.node_type.as_str(), "clip" | "note" | "group")
                {
                    return Err(StorageError::Invalid("Invalid canvas node or board"));
                }
                if insert_node.execute(params![
                    n.id,
                    n.board_id,
                    n.node_type,
                    n.clip_id,
                    n.title,
                    n.note_content,
                    n.x,
                    n.y,
                    n.width,
                    n.height,
                    n.color,
                    n.z_index,
                    at,
                ])? > 0
                {
                    ids.insert(n.id.as_str());
                }
            }
            let mut insert_edge = tx.prepare_cached(
                "INSERT INTO canvas_edges(id,board_id,source_node_id,target_node_id,label) VALUES(?1,?2,?3,?4,?5)",
            )?;
            for e in &state.edges {
                if e.board_id != board.id {
                    return Err(StorageError::Invalid("Invalid edge board"));
                }
                if ids.contains(e.source_node_id.as_str())
                    && ids.contains(e.target_node_id.as_str())
                {
                    insert_edge.execute(params![
                        e.id,
                        e.board_id,
                        e.source_node_id,
                        e.target_node_id,
                        e.label
                    ])?;
                }
            }
        }
        tx.commit()?;
        Ok(())
    }

    pub fn delete_board(&self, id: &str) -> Result<()> {
        self.conn
            .execute("DELETE FROM canvas_boards WHERE id=?1", [id])?;
        Ok(())
    }
}
