using RedistrictingViewer.Api.Models;
using Microsoft.EntityFrameworkCore;
using System.Reflection.Emit;

namespace RedistrictingViewer.Api.Data;

public class MapsDbContext : DbContext
{
    public MapsDbContext(DbContextOptions<MapsDbContext> options)
        : base(options) { }

    public DbSet<MapLayer> MapLayers => Set<MapLayer>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<MapLayer>()
            .HasIndex(m => new { m.State, m.LayerType, m.IsActive });

        modelBuilder.Entity<MapLayer>()
            .HasIndex(m => new { m.State, m.LayerType, m.ElectionYear });
    }
}