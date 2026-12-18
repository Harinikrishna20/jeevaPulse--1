function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildCompatibleDonorPipeline({
  recipientBloodGroup,
  compatibleGroups,
  city,
  requesterId,
  userCollection,
  limit = 100,
}) {
  const stages = [
    {
      $match: {
        availability: "available",
        shareInMatchDirectory: true,
        isDemo: { $ne: true },
      },
    },
    {
      $lookup: {
        from: userCollection,
        localField: "user",
        foreignField: "_id",
        as: "account",
      },
    },
    { $unwind: "$account" },
    {
      $match: {
        "account._id": { $ne: requesterId },
        "account.role": { $in: ["user", "donor", "requester", "volunteer"] },
        "account.isActive": true,
        "account.isDemo": { $ne: true },
        "account.bloodGroup": { $in: compatibleGroups },
        ...(city
          ? { "account.city": { $regex: `^${escapeRegex(city.trim())}$`, $options: "i" } }
          : {}),
      },
    },
    {
      $addFields: {
        compatibilityOrder: { $indexOfArray: [compatibleGroups, "$account.bloodGroup"] },
      },
    },
    { $sort: { compatibilityOrder: 1, "account.fullName": 1, "account._id": 1 } },
    {
      $facet: {
        items: [
          { $limit: limit },
          {
            $project: {
              _id: 0,
              id: "$account._id",
              name: "$account.fullName",
              bloodGroup: "$account.bloodGroup",
              location: "$account.city",
              availability: "$availability",
              exactMatch: { $eq: ["$account.bloodGroup", recipientBloodGroup] },
              isDemo: {
                $or: [
                  { $eq: ["$isDemo", true] },
                  { $eq: ["$account.isDemo", true] },
                ],
              },
            },
          },
        ],
        total: [{ $count: "count" }],
      },
    },
  ];

  return stages;
}

module.exports = { buildCompatibleDonorPipeline };
