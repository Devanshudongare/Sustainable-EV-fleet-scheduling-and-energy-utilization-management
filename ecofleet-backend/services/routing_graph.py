"""NetworkX graph model for computing EV routing distances and travel times."""

from typing import Any

import networkx as nx

from services.energy_model import road_distance_km


class FleetRoutingGraph:
    """Represents fleet locations (depot, deliveries, charging stations) as a graph."""

    def __init__(self, nodes: list[dict[str, Any]], average_speed_kmph: float = 35.0) -> None:
        self.nodes = nodes
        self.average_speed_kmph = max(average_speed_kmph, 1.0)
        self.graph = nx.Graph()
        self._build_graph()

    def _build_graph(self) -> None:
        for idx, node in enumerate(self.nodes):
            self.graph.add_node(idx, **node)

        n = len(self.nodes)
        for i in range(n):
            for j in range(i + 1, n):
                dist_km = road_distance_km(
                    self.nodes[i]["latitude"],
                    self.nodes[i]["longitude"],
                    self.nodes[j]["latitude"],
                    self.nodes[j]["longitude"],
                )
                travel_min = round((dist_km / self.average_speed_kmph) * 60.0, 2)
                self.graph.add_edge(i, j, distance_km=dist_km, travel_min=travel_min)

    def distance_matrix_km(self) -> list[list[float]]:
        """Return pairwise road distance matrix (km)."""
        n = len(self.nodes)
        matrix = [[0.0] * n for _ in range(n)]
        for i in range(n):
            for j in range(n):
                if i != j:
                    matrix[i][j] = self.graph[i][j]["distance_km"]
        return matrix

    def time_matrix_min(self) -> list[list[float]]:
        """Return pairwise travel duration matrix (minutes)."""
        n = len(self.nodes)
        matrix = [[0.0] * n for _ in range(n)]
        for i in range(n):
            for j in range(n):
                if i != j:
                    matrix[i][j] = self.graph[i][j]["travel_min"]
        return matrix

    def shortest_distance_km(self, source_idx: int, target_idx: int) -> float:
        """Compute shortest distance between two nodes using Dijkstra."""
        return float(
            nx.shortest_path_length(
                self.graph, source=source_idx, target=target_idx, weight="distance_km"
            )
        )
