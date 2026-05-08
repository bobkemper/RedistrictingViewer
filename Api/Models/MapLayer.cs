namespace RedistrictingViewer.Api.Models;

public class MapLayer
{
    public int Id { get; set; }

    // e.g. "FL", "GA", "NH"
    public string State { get; set; } = default!;

    // e.g. "CD", "PRECINCT", "STATEHOUSE"
    public string LayerType { get; set; } = default!;

    // For election-based layers (precincts); null for plans
    public int? ElectionYear { get; set; }

    // Internal identifier (optional)
    public string? PlanName { get; set; }

    // What the UI displays
    public string Label { get; set; } = default!;

    // geojson | vectortile (future-safe)
    public string DataFormat { get; set; } = "geojson";

    // Path served from wwwroot or tile server
    public string RelativeUrl { get; set; } = default!;

    public bool IsActive { get; set; } = true;

    public int SortOrder { get; set; }

    public DateTime CreatedUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedUtc { get; set; } = DateTime.UtcNow;
}
