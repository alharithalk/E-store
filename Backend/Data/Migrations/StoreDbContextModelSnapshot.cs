using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;

namespace Store.Api.Data.Migrations;

[DbContext(typeof(StoreDbContext))]
public sealed class StoreDbContextModelSnapshot : ModelSnapshot
{
    protected override void BuildModel(ModelBuilder modelBuilder) =>
        InitialCatalog.BuildInitialModel(modelBuilder);
}
