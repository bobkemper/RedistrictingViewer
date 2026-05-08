using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RedistrictingViewer.Migrations
{
    /// <inheritdoc />
    public partial class InitialMaps : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "MapLayers",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    State = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    LayerType = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    ElectionYear = table.Column<int>(type: "int", nullable: true),
                    PlanName = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Label = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    DataFormat = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    RelativeUrl = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MapLayers", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MapLayers_State_LayerType_ElectionYear",
                table: "MapLayers",
                columns: new[] { "State", "LayerType", "ElectionYear" });

            migrationBuilder.CreateIndex(
                name: "IX_MapLayers_State_LayerType_IsActive",
                table: "MapLayers",
                columns: new[] { "State", "LayerType", "IsActive" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MapLayers");
        }
    }
}
