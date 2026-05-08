
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.EntityFrameworkCore;
using RedistrictingViewer.Api.Data;
using RedistrictingViewer.Api.Models;

var builder = WebApplication.CreateBuilder(args);

// ---------------- Services ----------------

builder.Services.AddDbContext<MapsDbContext>(options =>
    options.UseSqlServer(
        builder.Configuration.GetConnectionString("MapsDb")
    ));

var app = builder.Build();

// ---------------- Middleware ----------------


var contentTypeProvider = new FileExtensionContentTypeProvider();

// Explicitly allow GeoJSON
contentTypeProvider.Mappings[".geojson"] = "application/geo+json";

app.UseDefaultFiles();

app.UseStaticFiles(new StaticFileOptions
{
    ContentTypeProvider = contentTypeProvider
});


// ---------------- Database seeding ----------------
// Runs ONCE if MapLayers is empty

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<MapsDbContext>();

    db.Database.Migrate(); // ensures DB + tables exist

    if (!db.MapLayers.Any())
    {
        db.MapLayers.AddRange(
    new MapLayer
    {
        State = "FL",
        LayerType = "CD",
        PlanName = "117th Congress",
        Label = "FL – 117th Congress",
        RelativeUrl = "/data/FL/fl_cd_117.geojson",
        SortOrder = 1
    }, new MapLayer
    {
        State = "FL",
        LayerType = "CD",
        PlanName = "118th Congress",
        Label = "FL – 118th Congress",
        RelativeUrl = "/data/FL/fl_cd_118.geojson",
        SortOrder = 2
    },
     new MapLayer
     {
         State = "FL",
         LayerType = "CD",
         PlanName = "119th Congress",
         Label = "FL – 119th Congress",
         RelativeUrl = "/data/FL/fl_cd_119.geojson",
         SortOrder = 3
     }, new MapLayer
     {
         State = "FL",
         LayerType = "CD",
         PlanName = "120th Congress",
         Label = "FL – 120th Congress",
         RelativeUrl = "/data/FL/fl_cd_120.geojson",
         SortOrder = 4
     }, new MapLayer
     {
         State = "FL",
         LayerType = "PRECINCT",
         ElectionYear = 2024,
         Label = "FL Precinct Results 2024",
         RelativeUrl = "/data/FL/precincts_2024.geojson",
         SortOrder = 1
     }
        );

        db.SaveChanges();
    }
}

// ---------------- API ----------------

app.MapGet("/api/maps/plans", async (string state, MapsDbContext db) =>
{
    return await db.MapLayers
        .Where(m =>
            m.State == state &&
            m.LayerType == "CD" &&
            m.IsActive)
        .OrderBy(m => m.SortOrder)
        .Select(m => new
        {
            m.Label,
            m.RelativeUrl
        })
        .ToListAsync();
});

app.MapGet("/api/maps/precincts", async (
    string state,
    int? year,
    MapsDbContext db) =>
{
    var query = db.MapLayers
        .Where(m =>
            m.State == state &&
            m.LayerType == "PRECINCT" &&
            m.IsActive);

    if (year.HasValue)
        query = query.Where(m => m.ElectionYear == year);

    return await query
        .OrderBy(m => m.ElectionYear)
        .Select(m => new
        {
            m.Label,
            m.ElectionYear,
            m.RelativeUrl
        })
        .ToListAsync();
});

app.Run();