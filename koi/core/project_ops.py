"""Pure mutations of the Project aggregate, without persistence side effects."""

from __future__ import annotations

from typing import Optional
from uuid import uuid4

from koi.core.models import (
    ALLOWED_CHILDREN,
    DEFAULT_KANBAN_COLUMNS,
    EdgeType,
    KANBAN_OWNER_TYPES,
    KanbanBoard,
    MethodResearchQuestion,
    Node,
    NodeType,
    Project,
)


def validate_tree_links(nodes: list[Node]) -> None:
    """Reject snapshots that would silently lose nodes when written to Markdown."""
    by_id = {node.id: node for node in nodes}
    if len(by_id) != len(nodes):
        raise ValueError("Duplicate node ID")
    for node in nodes:
        if node.parent_id is not None and node.parent_id not in by_id:
            raise ValueError(f"Unknown parent for node {node.id}")
    complete: set[str] = set()
    for node in nodes:
        path: set[str] = set()
        current = node
        while current.id not in complete:
            if current.id in path:
                raise ValueError("Node links cannot contain a cycle")
            path.add(current.id)
            if current.parent_id is None:
                break
            current = by_id[current.parent_id]
        complete.update(path)


def reparent_node(project: Project, node_id: str, parent_id: Optional[str]) -> Node:
    node = next((item for item in project.nodes if item.id == node_id), None)
    if node is None:
        raise ValueError("Node not found")
    if parent_id is not None and not any(item.id == parent_id for item in project.nodes):
        raise ValueError("Parent not found")
    if node.parent_id == parent_id:
        return node
    candidate = [item.model_copy(update={"parent_id": parent_id}) if item.id == node_id else item
                 for item in project.nodes]
    validate_tree_links(candidate)
    if parent_id is None and (node.edge_type != EdgeType.DIRECTION or node.edge_label):
        raise ValueError("A node with an annotated incoming edge cannot become a root")
    if parent_id is not None and (node.edge_type != EdgeType.DIRECTION or node.edge_label):
        parent = next(item for item in project.nodes if item.id == parent_id)
        validate_edge(parent, node.node_type, node.edge_type, node.edge_label)
    node.parent_id = parent_id
    return node


def _ensure_board(project: Project, owner_node_id: str) -> KanbanBoard:
    existing = next(
        (board for board in project.boards if board.owner_node_id == owner_node_id),
        None,
    )
    if existing is not None:
        return existing
    board = KanbanBoard(
        id=f"board-{owner_node_id}",
        owner_node_id=owner_node_id,
        columns=list(DEFAULT_KANBAN_COLUMNS),
        cards=[],
    )
    project.boards.append(board)
    return board


def add_node(
    project: Project,
    parent_id: str,
    node_type: NodeType,
    title: str,
    description: str = "",
    edge_type: EdgeType = EdgeType.DIRECTION,
    edge_label: str = "",
) -> Node:
    parent = next((node for node in project.nodes if node.id == parent_id), None)
    if parent is None:
        raise ValueError("Parent not found")
    allowed = ALLOWED_CHILDREN.get(parent.node_type, [])
    if node_type not in allowed:
        raise ValueError(f"Cannot add {node_type} under {parent.node_type}")
    validate_edge(parent, node_type, edge_type, edge_label)

    node = Node(
        id=f"n-{uuid4().hex}",
        project_id=project.id,
        parent_id=parent_id,
        node_type=node_type,
        title=title,
        description=description,
        edge_type=edge_type,
        edge_label=edge_label.strip(),
    )
    project.nodes.append(node)
    if node_type in KANBAN_OWNER_TYPES:
        _ensure_board(project, node.id)
    return node


def add_graph_node(project: Project, parent_id: Optional[str], node_type: NodeType, title: str,
                   node_id: Optional[str] = None, insertion_side: str = 'right',
                   sibling_order: Optional[list[str]] = None) -> Node:
    """Add a scientific node to a tree without imposing a fixed type sequence."""
    if node_type == NodeType.EXPERIMENT:
        raise ValueError("Experiments are stored on method boards")
    if parent_id is not None and not any(node.id == parent_id for node in project.nodes):
        raise ValueError("Parent not found")
    if insertion_side not in ('left', 'right'):
        raise ValueError("Invalid insertion side")
    if not title.strip():
        raise ValueError("Node title is required")
    if '\n' in title or '\r' in title:
        raise ValueError("Node title must be a single line")
    siblings = [i for i, existing in enumerate(project.nodes) if existing.parent_id == parent_id]
    if sibling_order is not None:
        expected = [project.nodes[i].id for i in siblings]
        if parent_id is None or len(sibling_order) != len(expected) or set(sibling_order) != set(expected):
            raise ValueError("Sibling nodes changed; refresh the tree")
        by_id = {project.nodes[i].id: project.nodes[i] for i in siblings}
        for index, sibling_id in zip(siblings, sibling_order):
            project.nodes[index] = by_id[sibling_id]
    node = Node(id=node_id or f"n-{uuid4().hex}", project_id=project.id, parent_id=parent_id,
                node_type=node_type, title=title.strip())
    if parent_id is not None and siblings and insertion_side == 'left':
        project.nodes.insert(siblings[0], node)
    else:
        project.nodes.append(node)
    if node_type in KANBAN_OWNER_TYPES:
        _ensure_board(project, node.id)
    return node


def validate_edge(parent: Node, node_type: NodeType, edge_type: EdgeType, label: str) -> None:
    if parent.node_type == NodeType.PROBLEM and node_type in (NodeType.METHOD, NodeType.PROGRAM):
        if edge_type not in (EdgeType.HYPOTHESIS, EdgeType.EVIDENCE):
            raise ValueError("Cannot add an implementation under a problem without a hypothesis or evidence edge")
    elif edge_type != EdgeType.DIRECTION:
        raise ValueError("Hypothesis and evidence edges must start at a problem")
    if edge_type == EdgeType.HYPOTHESIS and not label.strip():
        raise ValueError("Write the hypothesis on the edge")


def _validate_research_questions(
    project: Project,
    node: Node,
    questions: list[MethodResearchQuestion],
) -> list[MethodResearchQuestion]:
    if node.node_type != NodeType.METHOD:
        raise ValueError("Research questions are only allowed on method nodes")
    board = next(
        (item for item in project.boards if item.owner_node_id == node.id),
        None,
    )
    valid_card_ids = {card.id for card in board.cards} if board else set()
    cleaned: list[MethodResearchQuestion] = []
    for question_input in questions:
        question = question_input.question.strip()
        if not question:
            continue
        importance = max(1, min(5, int(question_input.importance)))
        card_id = (question_input.card_id or "").strip() or None
        if card_id and card_id not in valid_card_ids:
            raise ValueError(f"Unknown experiment card: {card_id}")
        cleaned.append(
            MethodResearchQuestion(
                id=question_input.id,
                question=question,
                answer=question_input.answer.strip(),
                narrative=question_input.narrative.strip(),
                certainty=question_input.certainty,
                importance=importance,
                card_id=card_id,
            )
        )
    return cleaned


def update_node(
    project: Project,
    node_id: str,
    *,
    title: Optional[str] = None,
    description: Optional[str] = None,
    research_questions: Optional[list[MethodResearchQuestion]] = None,
    root_type: Optional[NodeType] = None,
    edge_type: Optional[EdgeType] = None,
    edge_label: Optional[str] = None,
) -> Node:
    node = next(node for node in project.nodes if node.id == node_id)
    if title is not None and ('\n' in title or '\r' in title):
        raise ValueError("Node title must be a single line")
    if title is not None and not title.strip():
        raise ValueError("Node title must not be empty")
    if root_type is not None:
        if node.parent_id is not None or root_type not in ALLOWED_CHILDREN[None]:
            raise ValueError("Only a root can change its starting type")
        candidate = node.model_copy(update={"node_type": root_type})
        for child in project.nodes:
            if child.parent_id != node.id:
                continue
            if child.node_type not in ALLOWED_CHILDREN[root_type]:
                raise ValueError("Existing children are incompatible with this root type")
            validate_edge(candidate, child.node_type, child.edge_type, child.edge_label)
    if edge_type is not None or edge_label is not None:
        parent = next((item for item in project.nodes if item.id == node.parent_id), None)
        if parent is None:
            raise ValueError("Root nodes do not have an incoming edge")
        kind = edge_type if edge_type is not None else node.edge_type
        label = edge_label if edge_label is not None else node.edge_label
        validate_edge(parent, node.node_type, kind, label)
        node.edge_type, node.edge_label = kind, label.strip()
    if root_type is not None:
        node.node_type = root_type
    if title is not None:
        node.title = title
        # A graph can contain independent nodes. Only its first root supplies
        # the legacy tree title; renaming another disconnected node must not
        # silently rename the whole tree.
        if node.parent_id is None and next((item for item in project.nodes if item.parent_id is None), None) is node:
            project.title = title
    if description is not None:
        node.description = description
    if research_questions is not None:
        node.research_questions = _validate_research_questions(
            project,
            node,
            research_questions,
        )
    return node


def delete_node(project: Project, node_id: str) -> None:
    node = next(item for item in project.nodes if item.id == node_id)
    if node.parent_id is None:
        raise ValueError("Cannot delete root node")

    to_remove = {node_id}

    def collect_children(parent_id: str) -> None:
        for item in project.nodes:
            if item.parent_id == parent_id:
                to_remove.add(item.id)
                collect_children(item.id)

    collect_children(node_id)
    project.nodes = [item for item in project.nodes if item.id not in to_remove]
    project.boards = [
        board for board in project.boards if board.owner_node_id not in to_remove
    ]


def update_board(project: Project, board: KanbanBoard) -> KanbanBoard:
    for index, existing in enumerate(project.boards):
        if existing.id == board.id:
            project.boards[index] = board
            return board
    raise ValueError("Board not found")

